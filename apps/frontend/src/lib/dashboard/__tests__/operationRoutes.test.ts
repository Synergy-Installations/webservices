import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { NextRequest } from "next/server";
import { routeName } from "@com.synergy/frontend-backend-dashboard/operations/names";
import { COSTLY_LIMITS } from "@com.synergy/frontend-backend-dashboard/rateLimits";
import { createWorld, HOLZ, PROJECT, type World } from "./dailyWorld";

vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
vi.setConfig({ testTimeout: 30_000 });

const API = "../../../app/[locale]/api";
let world: World;
let routes: typeof import("../../../app/[locale]/api/dashboard/_company");
beforeAll(async () => {
  world = await createWorld();
  routes = await import("../../../app/[locale]/api/dashboard/_company");
}, 60_000);

beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.unstubAllEnvs();
  await world.reset();
  await world.setSwitches({ operations: true });
});

const notes = () =>
  world
    .list("OperationNote")
    .map(({ companyId, kind, name, count }) => [companyId, kind, name, count]);

const load = async () => {
  const { GET } = await import(`${API}/dashboard/operator/operations/route`);
  return world.call("olga", { GET });
};

describe("names", () => {
  it("say which route it was, and nothing of the company", () => {
    expect(
      routeName(
        "GET",
        "/at-AT/api/dashboard/submits/aaaaaaaaaaaaaaaaaaaaaaaa/steps",
        { locale: "at-AT", id: "aaaaaaaaaaaaaaaaaaaaaaaa" }
      )
    ).toBe("GET dashboard/submits/…/steps");
    // A name in an address looks like a part of the route.
    expect(
      routeName("POST", "/at-AT/api/forms/holz/anfrage/submit", {
        company: "holz",
        slug: "anfrage",
      })
    ).toBe("POST forms/…/…/submit");
    expect(routeName("GET", "/api/x/%E4%zz/Max%20Muster")).toBe("GET x/…/…");
  });
});

describe("what fails", () => {
  it("counts under the company, whether it answers or throws", async () => {
    const broken = {
      GET: routes.companyRoute(async () => {
        throw new Error("Max Muster, max@example.com");
      }),
      POST: routes.companyRoute(async () =>
        Response.json({ success: false }, { status: 502 })
      ),
    };
    await expect(world.call(["hanna", HOLZ], broken)).rejects.toThrow();
    await expect(world.call(["hanna", HOLZ], broken)).rejects.toThrow();
    await world.call("olga", broken, {}, { body: {} });
    expect(notes()).toEqual([
      [HOLZ, "error", "GET dashboard/x", 2],
      ["synergie", "error", "POST dashboard/x", 1],
    ]);
    expect(JSON.stringify(world.list("OperationNote"))).not.toMatch(/Muster/);

    const { status, body } = await load();
    expect(status).toBe(200);
    expect(body.data.companies).toMatchObject([
      { name: "Holz Muster", count: 2, today: 2 },
      { count: 1 },
    ]);
  });

  it("does not count a refused or successful request", async () => {
    const fine = {
      GET: routes.companyRoute(async () => Response.json({})),
      POST: routes.companyRoute(async () => Response.json({}, { status: 403 })),
    };
    await world.call("olga", fine);
    await world.call("olga", fine, {}, { body: {} });
    expect(notes()).toEqual([]);
  });

  it("keeps nothing while it is switched off, and answers all the same", async () => {
    await world.setSwitches({});
    const broken = {
      GET: routes.companyRoute(async () => Response.json({}, { status: 500 })),
    };
    expect((await world.call("olga", broken)).status).toBe(500);
    expect(notes()).toEqual([]);
    expect((await load()).status).toBe(404);
  });

  it("is for the admins of the operator only", async () => {
    const { GET } = await import(`${API}/dashboard/operator/operations/route`);
    expect((await world.call(null, { GET })).status).toBe(401);
    expect((await world.call("mario", { GET })).status).toBe(403);
    expect((await world.call(["hanna", HOLZ], { GET })).status).toBe(403);
  });
});

describe("slow queries", () => {
  it("are noted with the model and the route, not with what was asked", async () => {
    const { collectSlowQueries, noteQuery } =
      await import("@com.synergy/frontend-backend-dashboard/operations/slowQueries");
    const found: { name: string; ms: number }[] = [];
    await collectSlowQueries(found, async () => {
      noteQuery("Submit.find", 499);
      noteQuery("Submit.find", 800.4);
      vi.stubEnv("SLOW_QUERY_MS", "2000");
      noteQuery("Step.find", 900);
    });
    expect(found).toEqual([{ name: "Submit.find", ms: 800 }]);

    vi.unstubAllEnvs();
    const slow = {
      GET: routes.companyRoute(async () => {
        noteQuery("Submit.find", 1234);
        return Response.json({});
      }),
    };
    await world.call("olga", slow);
    expect(notes()).toEqual([
      ["synergie", "slow", "Submit.find · GET dashboard/x", 1],
    ]);
    expect((await load()).body.data.slow).toMatchObject([
      { count: 1, ms: 1234 },
    ]);
  });
});

describe("limits of expensive routes", () => {
  it("stop one person and tell them when to come back", async () => {
    const costly = {
      GET: routes.companyRoute(async () => Response.json({}), {
        costs: "export",
      }),
    };
    const { perSenderPerHour } = COSTLY_LIMITS.export;
    for (let i = 0; i < perSenderPerHour; i++) {
      expect((await world.call("olga", costly)).status).toBe(200);
    }
    const { status, body, response } = await world.call("olga", costly);
    expect(status).toBe(429);
    expect(body).toMatchObject({ code: "TOO_MANY" });
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    // Everybody else goes on, also in the other company.
    expect((await world.call("mario", costly)).status).toBe(200);
    expect((await world.call(["hanna", HOLZ], costly)).status).toBe(200);
  });

  it("nobody uses them up without a login", async () => {
    const costly = {
      GET: routes.companyRoute(async () => Response.json({}, { status: 401 }), {
        costs: "export",
      }),
    };
    await world.call(null, costly);
    expect(world.list("RateLimitCounter")).toEqual([]);
  });

  it("count for the company of the project", async () => {
    const costly = {
      GET: routes.projectRoute(async () => Response.json({}), { costs: "pdf" }),
    };
    await world.call("olga", costly, { id: PROJECT });
    expect(world.list("RateLimitCounter")).toHaveLength(2);
  });
});

describe("what browsers report", () => {
  it("goes to the operator without the page it was on", async () => {
    const { POST } = await import(`${API}/content-policy/route`);
    const send = (text: string) =>
      POST(
        new NextRequest("https://synergie.cc/at-AT/api/content-policy", {
          method: "POST",
          headers: { host: "synergie.cc", "x-forwarded-for": "203.0.113.5" },
          body: text,
        }),
        { params: { locale: "at-AT" } }
      );
    const report = JSON.stringify({
      "csp-report": {
        "document-uri": "https://synergie.cc/geheim",
        "effective-directive": "img-src",
        "blocked-uri": "http://bild.example/a.png",
      },
    });
    expect((await send(report)).status).toBe(204);
    expect((await send("kein JSON")).status).toBe(204);
    expect(notes()).toEqual([
      ["synergie", "policy", "img-src http://bild.example", 1],
    ]);
  });
});

describe("health", () => {
  it("says whether the database answers and nothing else", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const ping = vi.fn().mockResolvedValue({ ok: 1 });
    Object.assign(mongoose.connection, { db: { admin: () => ({ ping }) } });
    const { GET } = await import(`${API}/health/route`);
    const ask = async () => {
      const response = await GET(
        new NextRequest("https://synergie.cc/at-AT/api/health")
      );
      return [response.status, await response.json()];
    };
    expect(await ask()).toEqual([200, { ok: true }]);
    await ask();
    // Many questions, one ping.
    expect(ping).toHaveBeenCalledTimes(1);
    ping.mockRejectedValue(new Error("mongodb://name:wort@host"));
    vi.setSystemTime(Date.now() + 60_000);
    expect(await ask()).toEqual([503, { ok: false }]);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      "mongodb://"
    );
    vi.useRealTimers();
  });
});
