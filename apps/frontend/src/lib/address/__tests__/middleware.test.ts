import { beforeEach, describe, expect, it, vi } from "vitest";
import { type NextFetchEvent, NextRequest, NextResponse } from "next/server";
import type { AddressInfo } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import { readAddress } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";

/**
 * The whole middleware, without Clerk and the network: which address opens
 * what, and what the pages are told.
 */

const { state } = vi.hoisted(() => ({
  state: {
    /** Whom the login was made for; null: signed out. */
    azp: null as string | null,
    addresses: {} as Record<string, unknown>,
    asked: [] as string[],
    /** Options of Clerk for the last request. */
    options: null as any,
  },
}));

vi.mock("@clerk/nextjs/server", () => ({
  clerkMiddleware: (handler: any, options: any) => async (req: any) => {
    state.options = options;
    const auth = Object.assign(
      async () => ({ sessionClaims: state.azp ? { azp: state.azp } : null }),
      {
        protect: async () => {
          if (!state.azp) throw new Error("SIGN_IN");
        },
      }
    );
    try {
      return await handler(auth, req);
    } catch {
      return NextResponse.redirect("https://sign-in.invalid/");
    }
  },
}));
vi.mock("next-intl/middleware", () => ({
  default: () => (req: NextRequest) =>
    NextResponse.next({ request: { headers: req.headers } }),
}));

import middleware from "../../../middleware";
import { forgetAddresses } from "../findAddress";
import { forgetFrames } from "../formPages";

const LOOK = { color: "", accentColor: "", logo: "" };
const company = (over: object = {}): AddressInfo => ({
  kind: "company",
  id: "a".repeat(24),
  name: "Holz Müller",
  look: LOOK,
  dashboard: true,
  website: true,
  isOwnDomain: false,
  dashboardOrigin: null,
  ...over,
});

const open = async (
  url: string,
  headers: Record<string, string> = {}
): Promise<{
  status: number;
  to: string | null;
  text: string;
  /** What a page reads from the request. */
  page: (name: string) => string | null;
  robots: string | null;
  /** Which websites may show it inside. */
  frames: string | null;
  cookies: string | null;
  rewritten: string | null;
}> => {
  const { host, protocol } = new URL(url);
  const response = (await middleware(
    new NextRequest(url, {
      headers: { host, "x-forwarded-proto": protocol.slice(0, -1), ...headers },
    }),
    {} as NextFetchEvent
  )) as Response;
  return {
    status: response.status,
    to: response.headers.get("location"),
    text: response.status >= 400 ? await response.text() : "",
    page: (name) => response.headers.get(`x-middleware-request-${name}`),
    robots: response.headers.get("x-robots-tag"),
    frames: response.headers.get("content-security-policy"),
    cookies: response.headers.get("set-cookie"),
    rewritten: response.headers.get("x-middleware-rewrite"),
  };
};

beforeEach(() => {
  forgetAddresses();
  forgetFrames();
  state.options = null;
  state.azp = null;
  state.asked = [];
  state.addresses = {
    "holz.synergie.cc": company(),
    "alt.synergie.cc": { kind: "moved", slug: "holz" },
    "aus.synergie.cc": { kind: "off" },
    "fehlt.synergie.cc": { kind: "unknown" },
    "portal.holz.example": company({ isOwnDomain: true }),
    "start.holz.example": company({
      isOwnDomain: true,
      dashboard: false,
      dashboardOrigin: "https://holz.synergie.cc",
    }),
  };
  vi.stubGlobal("fetch", async (url: URL) => {
    if (url.pathname.endsWith("/frame")) {
      state.asked.push(url.pathname);
      return url.pathname.includes("/holz/")
        ? Response.json({
            data: { origins: ["https://www.holz.example"], language: "en" },
          })
        : Response.json({}, { status: 503 });
    }
    const host = url.searchParams.get("host")!;
    state.asked.push(host);
    const found = state.addresses[host];
    return found
      ? Response.json(found)
      : Response.json({ error: "UNAVAILABLE" }, { status: 503 });
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("the website of the operator", () => {
  it("works as before, without asking anything", async () => {
    for (const host of [
      "synergie.cc",
      "www.synergie.cc",
      "synergiemontagen.eco",
      "webservices-git-x.vercel.app",
      "localhost:3000",
    ]) {
      const { status, page, robots } = await open(`https://${host}/at-AT`);
      expect(status, host).toBe(200);
      expect(page("x-company-address")).toBeNull();
      expect(robots).toBeNull();
    }
    expect(state.asked).toEqual([]);
    expect(state.options).toEqual({ debug: false });
    expect((await open("https://synergie.cc/at-AT/dashboard")).to).toContain(
      "sign-in.invalid"
    );
  });

  it("believes nothing a visitor says about the address", async () => {
    const forged = encodeURIComponent(JSON.stringify(company()));
    const { page } = await open("https://synergie.cc/at-AT", {
      "x-company-address": forged,
      "x-return-origin": "https://evil.example",
    });
    expect(page("x-company-address")).toBeNull();
    expect(page("x-return-origin")).toBeNull();
  });

  it("refuses a login that was made under the domain of a company", async () => {
    state.azp = "https://portal.holz.example";
    for (const path of ["/at-AT/dashboard", "/at-AT/api/dashboard/me"]) {
      expect((await open(`https://synergie.cc${path}`)).status).toBe(401);
      expect((await open(`https://holz.synergie.cc${path}`)).status).toBe(401);
    }
    expect(
      (await open("https://portal.holz.example/at-AT/dashboard")).status
    ).toBe(200);
  });

  it("sends people back after signing in, only to a domain that is set up", async () => {
    const signIn = async (target: string) =>
      (
        await open(
          `https://synergie.cc/at-AT/sign-in?redirect_url=${encodeURIComponent(target)}`
        )
      ).page("x-return-origin");
    expect(await signIn("https://portal.holz.example/at-AT/dashboard")).toBe(
      "https://portal.holz.example"
    );
    for (const other of [
      "https://start.holz.example/",
      "https://evil.example/",
      "http://portal.holz.example/",
      "/at-AT/dashboard",
    ]) {
      expect(await signIn(other), other).toBeNull();
    }
  });
});

describe("<firma>.synergie.cc", () => {
  it("has the dashboard and the questionnaires, nothing of the website", async () => {
    expect((await open("https://holz.synergie.cc/")).to).toBe(
      "https://holz.synergie.cc/dashboard"
    );
    expect((await open("https://holz.synergie.cc/en/kontakt")).to).toBe(
      "https://holz.synergie.cc/en/dashboard"
    );
    const { status, page, robots } = await open(
      "https://holz.synergie.cc/at-AT/sign-in"
    );
    expect(status).toBe(200);
    expect(readAddress(page("x-company-address"))?.name).toBe("Holz Müller");
    expect(robots).toBe("noindex, nofollow");
    expect(state.options).toEqual({
      authorizedParties: ["https://holz.synergie.cc", "https://synergie.cc"],
    });
    // Asked once, then known for a minute.
    expect(state.asked).toEqual(["holz.synergie.cc"]);
  });

  it("an old one leads to the new one; what is open goes on", async () => {
    expect(
      (await open("https://alt.synergie.cc/at-AT/dashboard/submits/1?a=b")).to
    ).toBe("https://holz.synergie.cc/at-AT/dashboard/submits/1?a=b");
    expect(
      (await open("https://alt.synergie.cc/at-AT/api/dashboard/me")).status
    ).toBe(200);
  });

  it("leads to the website while it is switched off", async () => {
    expect((await open("https://aus.synergie.cc/at-AT/dashboard")).to).toBe(
      "https://synergie.cc/at-AT/dashboard"
    );
  });

  it("says so if there is none, or nobody can say", async () => {
    const unknown = await open("https://fehlt.synergie.cc/");
    expect(unknown.status).toBe(404);
    expect(unknown.text).toContain("Diese Adresse gibt es nicht");
    const down = await open("https://weg.synergie.cc/");
    expect(down.status).toBe(503);
    // Asked again next time; the routes find the company themselves.
    expect(
      (await open("https://weg.synergie.cc/at-AT/api/dashboard/me")).status
    ).toBe(200);
    expect(state.asked).toHaveLength(3);
  });

  it("works while developing", async () => {
    expect((await open("http://holz.localhost:3000/")).to).toBeNull();
    state.addresses["holz.localhost"] = company();
    forgetAddresses();
    expect((await open("http://holz.localhost:3000/")).to).toBe(
      "http://holz.localhost:3000/dashboard"
    );
    state.addresses["alt.localhost"] = { kind: "moved", slug: "holz" };
    expect((await open("http://alt.localhost:3000/dashboard")).to).toBe(
      "http://holz.localhost:3000/dashboard"
    );
  });
});

describe("own questionnaires", () => {
  const address = "https://synergie.cc/f/holz/anfrage";

  it("open without Clerk, cookies and the website", async () => {
    for (const url of [
      address,
      "https://synergie.cc/en/f/holz/anfrage",
      "https://holz.synergie.cc/f/holz/anfrage",
      "https://start.holz.example/f/holz/anfrage",
    ]) {
      const form = await open(url);
      expect(form.status, url).toBe(200);
      expect(form.cookies, url).toBeNull();
      expect(form.page("x-own-form"), url).toBe("en");
      expect(new URL(form.rewritten!).pathname, url).toBe(
        "/at-AT/f/holz/anfrage"
      );
      expect(form.robots, url).toBe("noindex, nofollow");
    }
    expect(state.options).toBeNull();
  });

  it("only the slim version stands on the listed websites", async () => {
    expect((await open(address)).frames).toBe("frame-ancestors 'self'");
    expect((await open(`${address}/einbetten`)).frames).toBe(
      "frame-ancestors 'self' https://www.holz.example"
    );
    // Nobody can say: nowhere else.
    expect(
      (await open("https://synergie.cc/f/weg/anfrage/einbetten")).frames
    ).toBe("frame-ancestors 'self'");
  });

  it("their routes need no login and get no cookie", async () => {
    const { status, cookies } = await open(
      "https://synergie.cc/at-AT/api/forms/holz/anfrage/count"
    );
    expect(status).toBe(200);
    expect(cookies).toBeNull();
    expect(state.options).toBeNull();
    expect(state.asked).toEqual([]);
  });

  it("nothing else may stand inside another website", async () => {
    for (const url of [
      "https://synergie.cc/at-AT",
      "https://synergie.cc/at-AT/sign-in",
      "https://synergie.cc/at-AT/dashboard",
      "https://holz.synergie.cc/at-AT/dashboard",
      "https://fehlt.synergie.cc/",
      "https://synergie.cc/f/holz",
    ]) {
      expect((await open(url)).frames, url).toBe("frame-ancestors 'self'");
    }
  });

  it("nobody can pretend to be one", async () => {
    const { page } = await open("https://synergie.cc/at-AT", {
      "x-own-form": "de",
    });
    expect(page("x-own-form")).toBeNull();
  });
});

describe("the own domain of a company", () => {
  it("signs in on the website and comes back", async () => {
    const { to } = await open(
      "https://portal.holz.example/at-AT/sign-up?__clerk_ticket=abc"
    );
    const url = new URL(to!);
    expect(url.origin + url.pathname).toBe("https://synergie.cc/at-AT/sign-up");
    expect(url.searchParams.get("__clerk_ticket")).toBe("abc");
    expect(url.searchParams.get("redirect_url")).toBe(
      "https://portal.holz.example/at-AT/dashboard"
    );
    // Never to somebody else.
    const other = await open(
      "https://portal.holz.example/sign-in?redirect_url=https://portal.holz.example.evil.example/"
    );
    expect(new URL(other.to!).searchParams.get("redirect_url")).toBe(
      "https://portal.holz.example/at-AT/dashboard"
    );
  });

  it("accepts only logins that were made there", async () => {
    await open("https://portal.holz.example/at-AT/dashboard");
    expect(state.options).toMatchObject({
      authorizedParties: ["https://portal.holz.example"],
      isSatellite: true,
      domain: "portal.holz.example",
      signInUrl: "https://synergie.cc/at-AT/sign-in",
    });
  });

  it("with questionnaires only, the dashboard is elsewhere", async () => {
    expect(
      (await open("https://start.holz.example/at-AT/f/holz/anfrage")).status
    ).toBe(200);
    expect((await open("https://start.holz.example/at-AT/dashboard")).to).toBe(
      "https://holz.synergie.cc/at-AT/dashboard"
    );
    expect((await open("https://start.holz.example/")).status).toBe(404);
  });

  it("opens nothing while nobody can say whose it is", async () => {
    for (const path of ["/", "/at-AT/api/dashboard/me"]) {
      expect((await open(`https://neu.holz.example${path}`)).status).toBe(503);
    }
  });
});
