import { describe, expect, it } from "vitest";
import { type CompanyState, companyAddress } from "../../platform/companyRules";
import {
  type AddressInfo,
  companyOrigin,
  isForeignLogin,
  nextFormerSlugs,
  readAddress,
  splitPath,
  stepAt,
  writeAddress,
} from "../addressRules";
import {
  dnsEntries,
  type DomainFacts,
  domainStatus,
  mainDomain,
  parseDomain,
  readyPurposes,
} from "../domains";
import { NO_LOOK } from "../look";
import { parseSupportGrant, visitedArea } from "../supportRules";

const LOCALES = ["at-AT", "en"];

describe("what opens under the address of a company", () => {
  const at = (path: string, over: object = {}) =>
    stepAt(
      { dashboard: true, website: true, dashboardOrigin: null, ...over },
      splitPath(path, LOCALES).page
    );

  it("signing in, the dashboard and questionnaires; everything else leads there", () => {
    for (const path of [
      "/at-AT/dashboard/projekte",
      "/dashboard",
      "/en/sign-in",
      "/sign-up/verify",
      "/at-AT/f/holz/anfrage",
      "/at-AT/api/dashboard/me",
    ]) {
      expect(at(path), path).toBe("open");
    }
    for (const path of ["/", "/at-AT", "/at-AT/ueber-uns", "/en/kontakt"]) {
      expect(at(path), path).toBe("dashboard");
    }
  });

  it("only questionnaires where nobody signs in", () => {
    const only = { dashboard: false };
    expect(at("/at-AT/f/holz/anfrage", only)).toBe("open");
    expect(at("/", only)).toBe("missing");
    expect(at("/dashboard", only)).toBe("missing");
    expect(
      at("/dashboard", { ...only, dashboardOrigin: "https://holz.synergie.cc" })
    ).toBe("elsewhere");
    expect(at("/f/holz/anfrage", { website: false })).toBe("missing");
  });

  it("travels to the pages in a header", () => {
    const info: AddressInfo = {
      kind: "company",
      id: "a",
      name: "Müller & Söhne",
      look: NO_LOOK,
      dashboard: true,
      website: true,
      isOwnDomain: false,
      dashboardOrigin: null,
    };
    expect(writeAddress(info)).toMatch(/^[\x20-\x7e]+$/);
    expect(readAddress(writeAddress(info))).toEqual(info);
    for (const wrong of [null, "", "%", "5", '{"kind":"off"}']) {
      expect(readAddress(wrong)).toBeNull();
    }
  });
});

describe("where links of a company lead", () => {
  const company = {
    slug: "holz",
    domains: [
      { host: "start.holz.example", purpose: "website", state: "active" },
      { host: "alt.holz.example", purpose: "dashboard", state: "pending" },
      { host: "kunden.holz.example", purpose: "dashboard", state: "active" },
    ],
  };
  const on = { companyAddresses: true, companyDashboardDomains: true };

  it("to its own domain, else to its slug, and only if switched on", () => {
    expect(companyOrigin(company, on)).toBe("https://kunden.holz.example");
    expect(
      companyOrigin(company, { ...on, companyDashboardDomains: false })
    ).toBe("https://holz.synergie.cc");
    expect(companyOrigin({ slug: null, domains: [] }, on)).toBeNull();
    expect(companyOrigin(company, { ...on, companyAddresses: false })).toBe(
      null
    );
  });
});

describe("an old slug", () => {
  const now = new Date("2027-01-01T00:00:00Z");
  const later = new Date("2027-02-01T00:00:00Z");

  it("leads to the new one for 90 days", () => {
    const [first] = nextFormerSlugs([], { from: "a1", to: "b1", now });
    expect(first).toEqual({
      slug: "a1",
      until: new Date("2027-04-01T00:00:00Z"),
    });
    expect(
      nextFormerSlugs([first], { from: "b1", to: "c1", now: later }).map(
        ({ slug }) => slug
      )
    ).toEqual(["a1", "b1"]);
    // Back again: it is the current one, not a former one.
    expect(
      nextFormerSlugs([first], { from: "b1", to: "a1", now: later }).map(
        ({ slug }) => slug
      )
    ).toEqual(["b1"]);
    expect(
      nextFormerSlugs([first], {
        from: "b1",
        to: "c1",
        now: new Date("2027-05-01T00:00:00Z"),
      }).map(({ slug }) => slug)
    ).toEqual(["b1"]);
    expect(nextFormerSlugs([], { from: null, to: "a1", now })).toEqual([]);
  });
});

describe("a login made for the domain of a company", () => {
  const own = "https://portal.holz.example";

  it("opens nothing anywhere else", () => {
    for (const host of [
      "synergie.cc",
      "www.synergie.cc",
      "dach.synergie.cc",
      "portal.dach.example",
      "localhost:3000",
    ]) {
      expect(isForeignLogin(own, host), host).toBe(true);
    }
    expect(isForeignLogin(own, "portal.holz.example")).toBe(false);
  });

  it("logins of the operator stay as they were", () => {
    for (const madeFor of [
      "https://synergie.cc",
      "https://www.synergie.cc",
      "https://holz.synergie.cc",
      "https://synergiemontagen.eco",
      "http://localhost:3000",
      "https://webservices-abc.vercel.app",
      "tauri://localhost",
      null,
      undefined,
    ]) {
      expect(isForeignLogin(madeFor, "synergie.cc"), String(madeFor)).toBe(
        false
      );
    }
    expect(companyAddress("synergiemontagen.eco")).toBeNull();
  });
});

describe("typing an own domain", () => {
  it("takes what people paste", () => {
    for (const typed of [
      "portal.firma.at",
      " https://Portal.Firma.at/start?x=1 ",
      "portal.firma.at.",
    ]) {
      expect(parseDomain(typed)).toEqual({ value: "portal.firma.at" });
    }
    expect(parseDomain("büro.firma.at")).toEqual({
      value: "xn--bro-hoa.firma.at",
    });
    expect(mainDomain("portal.firma.co.at")).toBe("firma.co.at");
  });

  it("refuses main domains, ours and nonsense", () => {
    for (const main of ["firma.at", "www.firma.at", "firma.co.at"]) {
      expect(parseDomain(main), main).toEqual({
        error: expect.stringContaining("Hauptadresse"),
      });
    }
    for (const wrong of [
      "",
      null,
      "firma",
      "portal.synergie.cc",
      "synergie.cc",
      "x.synergiemontagen.eco",
      "x.vercel.app",
      "localhost",
      "x.localhost",
      "192.168.0.1",
      "a..firma.at",
      "-a.firma.at",
      "portal firma.at",
      "user@portal.firma.at:99999",
    ]) {
      expect(parseDomain(wrong), String(wrong)).toEqual({
        error: expect.any(String),
      });
    }
  });
});

describe("the way of a domain", () => {
  const facts = (over: Partial<DomainFacts> = {}): DomainFacts => ({
    host: "portal.firma.at",
    purposes: { website: true, dashboard: true },
    token: "abc",
    target: "x1.vercel-dns-0.com",
    hostingProof: null,
    login: [
      { host: "clerk.portal.firma.at", value: "frontend-api.clerk.services" },
    ],
    done: { proof: true, pointing: true, hosting: true, login: true },
    checkedAt: "2027-01-01T00:00:00Z",
    ...over,
  });
  const none = { website: false, dashboard: false };

  it("shows exactly what has to be typed", () => {
    expect(
      dnsEntries(facts()).map(({ type, name, value }) => [type, name, value])
    ).toEqual([
      ["TXT", "_synergie.portal", "synergie-verify=abc"],
      ["CNAME", "portal", "x1.vercel-dns-0.com"],
      ["CNAME", "clerk.portal", "frontend-api.clerk.services"],
    ]);
  });

  it("nothing works without the proof", () => {
    const all = { website: true, dashboard: true };
    expect(readyPurposes(facts(), true)).toEqual(all);
    expect(readyPurposes(facts(), false)).toEqual({ ...all, dashboard: false });
    expect(readyPurposes(facts({ login: [] }), true).dashboard).toBe(false);
    for (const step of ["proof", "pointing", "hosting"] as const) {
      const done = { ...facts().done, [step]: false };
      expect(readyPurposes(facts({ done }), true), step).toEqual(none);
    }
  });

  it("says in words how far it is", () => {
    const stage = (over: Partial<DomainFacts>, active = none) =>
      domainStatus(facts(over), active).stage;
    const missing = {
      proof: false,
      pointing: false,
      hosting: false,
      login: false,
    };
    expect(stage({ checkedAt: null })).toBe("new");
    expect(stage({ done: missing })).toBe("waiting");
    expect(stage({})).toBe("waiting");
    expect(stage({}, { website: true, dashboard: true })).toBe("active");
    expect(stage({}, { website: true, dashboard: false })).toBe("waiting");
    expect(stage({ done: missing }, { website: true, dashboard: true })).toBe(
      "broken"
    );
    expect(domainStatus(facts({ done: missing }), none).label).toBe(
      "3 Einträge fehlen"
    );
  });
});

describe("access for help", () => {
  const now = new Date("2027-01-01T12:00:00Z");

  it("is for 1, 3 or 7 days, only looking unless chosen", () => {
    expect(parseSupportGrant({ days: 3 }, now)).toEqual({
      value: { level: "read", until: new Date("2027-01-04T12:00:00Z") },
    });
    expect(parseSupportGrant({ days: "7", level: "write" }, now)).toMatchObject(
      { value: { level: "write" } }
    );
    for (const wrong of [
      null,
      {},
      { days: 30 },
      { days: 0 },
      { days: 1, level: "all" },
    ]) {
      expect(parseSupportGrant(wrong, now)).toEqual({
        error: expect.any(String),
      });
    }
  });

  it("names what somebody looked at", () => {
    expect(visitedArea("/at-AT/api/dashboard/settings/company")).toEqual({
      key: "settings",
      name: "Einstellungen",
    });
    expect(visitedArea("/at-AT/api/dashboard/constructor").name).toBe(
      "Bereich „constructor“"
    );
  });
});

const STATES: CompanyState[] = ["active", "readOnly", "closed"];
it("every state has a name", async () => {
  const { STATE_NAMES } = await import("../addressRules");
  expect(Object.keys(STATE_NAMES)).toEqual(STATES);
});
