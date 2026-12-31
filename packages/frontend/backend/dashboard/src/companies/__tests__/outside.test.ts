import { beforeEach, describe, expect, it, vi } from "vitest";
import { hosting, loginService, missingForHosting } from "../outside";

/** Answers in the shape of the documentation; nothing leaves this machine. */

const HOST = "portal.firma.example";
type Reply = { status: number; body?: unknown };

function answering(...replies: Reply[]) {
  const calls: { method: string; url: string; body: unknown }[] = [];
  const load = (async (url: string, init: RequestInit) => {
    calls.push({
      method: init.method!,
      url,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const reply = replies.shift();
    if (!reply) throw new TypeError("fetch failed");
    return new Response(JSON.stringify(reply.body ?? {}), {
      status: reply.status,
    });
  }) as unknown as typeof fetch;
  return { load, calls };
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("VERCEL_API_TOKEN", "token");
  vi.stubEnv("VERCEL_PROJECT_ID", "prj_1");
  vi.stubEnv("VERCEL_TEAM_ID", "team_1");
  vi.stubEnv("CLERK_SECRET_KEY", "sk_test_none");
});

describe("the hosting", () => {
  it("says where a domain has to point to", async () => {
    const { load, calls } = answering({
      status: 200,
      body: {
        misconfigured: true,
        recommendedCNAME: [
          { rank: 2, value: "cname.vercel-dns.com." },
          { rank: 1, value: "X1.vercel-dns-0.com." },
        ],
      },
    });
    expect(await hosting(load).look(HOST)).toEqual({
      target: "x1.vercel-dns-0.com",
      isPointing: false,
    });
    expect(calls[0].url).toBe(
      `https://api.vercel.com/v6/domains/${HOST}/config?projectIdOrName=prj_1&teamId=team_1`
    );
  });

  it("adds a domain, also if it is there already", async () => {
    const proof = {
      verified: false,
      verification: [
        { type: "TXT", domain: "_vercel.firma.example", value: "vc-1" },
      ],
    };
    const first = answering({ status: 200, body: proof });
    expect(await hosting(first.load).add(HOST)).toEqual({
      isVerified: false,
      proof: { host: "_vercel.firma.example", value: "vc-1" },
    });
    expect(first.calls).toEqual([
      {
        method: "POST",
        url: "https://api.vercel.com/v10/projects/prj_1/domains?teamId=team_1",
        body: { name: HOST },
      },
    ]);
    const again = answering(
      { status: 409 },
      { status: 200, body: { verified: true } }
    );
    expect(await hosting(again.load).add(HOST)).toEqual({
      isVerified: true,
      proof: null,
    });
    const foreign = answering({ status: 409 }, { status: 404 });
    await expect(hosting(foreign.load).add(HOST)).rejects.toMatchObject({
      problem: "TAKEN",
    });
  });

  it("tells apart who can do something about it", async () => {
    for (const [status, problem] of [
      [401, "NOT_SET_UP"],
      [402, "NOT_SET_UP"],
      [403, "NOT_SET_UP"],
      [500, "UNREACHABLE"],
    ] as const) {
      await expect(
        hosting(answering({ status }).load).add(HOST)
      ).rejects.toMatchObject({ problem });
    }
    await expect(hosting(answering().load).look(HOST)).rejects.toMatchObject({
      problem: "UNREACHABLE",
    });
    await hosting(answering({ status: 404 }).load).remove(HOST);
  });

  it("asks nobody without the environment", async () => {
    vi.stubEnv("VERCEL_API_TOKEN", "");
    const { load, calls } = answering({ status: 200 });
    expect(missingForHosting()).toEqual(["VERCEL_API_TOKEN"]);
    await expect(hosting(load).look(HOST)).rejects.toMatchObject({
      problem: "NOT_SET_UP",
    });
    expect(calls).toEqual([]);
  });
});

describe("the login service", () => {
  const satellite = {
    id: "dmn_1",
    name: HOST,
    is_satellite: true,
    cname_targets: [
      {
        host: `clerk.${HOST}`,
        value: "frontend-api.clerk.services",
        required: true,
      },
      { host: `x.${HOST}`, value: "other", required: false },
    ],
  };
  const expected = {
    id: "dmn_1",
    entries: [{ host: `clerk.${HOST}`, value: "frontend-api.clerk.services" }],
  };

  it("registers the domain once", async () => {
    const first = answering(
      { status: 200, body: { data: [] } },
      { status: 200, body: satellite }
    );
    expect(await loginService(first.load).add(HOST)).toEqual(expected);
    expect(first.calls[1]).toMatchObject({
      method: "POST",
      url: "https://api.clerk.com/v1/domains",
      body: { name: HOST, is_satellite: true },
    });
    const again = answering({ status: 200, body: { data: [satellite] } });
    expect(await loginService(again.load).add(HOST)).toEqual(expected);
    expect(again.calls).toHaveLength(1);
  });

  it("a plan without this is something for the operator", async () => {
    const { load } = answering(
      { status: 200, body: { data: [] } },
      { status: 402 }
    );
    await expect(loginService(load).add(HOST)).rejects.toMatchObject({
      problem: "NOT_SET_UP",
    });
  });
});
