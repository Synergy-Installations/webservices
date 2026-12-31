import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  on: new Set<string>(),
  signedInAs: null as string | null,
  allowed: true,
  createLoginCode: vi.fn(),
  takeLoginCode: vi.fn(),
  createSignInToken: vi.fn(),
  saveDevice: vi.fn(),
  forgetDevice: vi.fn(),
}));

vi.mock("../../../app/[locale]/api/dashboard/_company", async () =>
  (await import("../../dashboard/__tests__/operatorRoutes")).operatorRoutes()
);
vi.mock("@clerk/nextjs/server", () => ({
  clerkClient: async () => ({
    signInTokens: { createSignInToken: mocks.createSignInToken },
  }),
}));
vi.mock("@com.synergy/frontend-backend-dashboard/mongodb", () => ({
  dbConnect: async () => {},
}));
vi.mock("@com.synergy/frontend-backend-dashboard/rateLimit", () => ({
  checkRateLimit: async () => ({
    allowed: mocks.allowed,
    retryAfterSeconds: 60,
  }),
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/platform/featureStore",
  async () => {
    const { resolveFeatures } =
      await import("@com.synergy/frontend-backend-dashboard/platform/features");
    return {
      isFeatureOn: async (key: string) => mocks.on.has(key),
      loadFeatures: async () => resolveFeatures({}),
    };
  }
);
vi.mock("@com.synergy/frontend-backend-dashboard/app/loginCodes", () => ({
  createLoginCode: mocks.createLoginCode,
  takeLoginCode: mocks.takeLoginCode,
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/app/devices",
  async (original) => ({
    ...(await original<object>()),
    saveDevice: mocks.saveDevice,
    forgetDevice: mocks.forgetDevice,
  })
);
vi.mock("../../../app/[locale]/api/dashboard/_auth", () => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });
  return {
    json,
    requireUser: async () =>
      mocks.signedInAs
        ? { ctx: { userId: mocks.signedInAs, dbUserId: "db-1" } }
        : { error: json({ success: false }, 401) },
  };
});
vi.mock("../../../app/[locale]/api/dashboard/_submitWrite", () => {
  const answer = (status: number) => () =>
    new Response(JSON.stringify({ success: false }), { status });
  return {
    badRequest: answer(400),
    failed: answer(500),
    readJsonBody: (req: Request) => req.json().catch(() => null),
  };
});

import { DELETE, PUT } from "../../../app/[locale]/api/app/devices/route";
import { POST as createCode } from "../../../app/[locale]/api/app/login/code/route";
import { POST as trade } from "../../../app/[locale]/api/app/login/token/route";

const params = { params: { locale: "at-AT" } };
const request = (method: string, body: unknown) =>
  new NextRequest("https://www.synergie.cc/at-AT/api/app", {
    method,
    body: JSON.stringify(body),
  });
const secret = (letter: string) => letter.repeat(43);
const login = { code: secret("c"), verifier: secret("v") };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.on = new Set(["appSignIn", "appPush"]);
  mocks.signedInAs = "user_eva";
  mocks.allowed = true;
  mocks.createLoginCode.mockResolvedValue(secret("c"));
  mocks.takeLoginCode.mockResolvedValue("user_eva");
  mocks.createSignInToken.mockResolvedValue({ token: "ticket" });
});

describe("„In der App weiter“", () => {
  it("makes a code for whoever is signed in in the browser", async () => {
    const answer = await createCode(
      request("POST", { challenge: secret("x"), clerkUserId: "user_max" })
    );
    expect(answer.status).toBe(201);
    expect((await answer.json()).data).toEqual({ code: secret("c") });
    expect(mocks.createLoginCode).toHaveBeenCalledWith({
      clerkUserId: "user_eva",
      challenge: secret("x"),
    });
  });

  it("makes none without a login, a challenge or the switch", async () => {
    const valid = { challenge: secret("x") };
    expect((await createCode(request("POST", {}))).status).toBe(400);
    mocks.signedInAs = null;
    expect((await createCode(request("POST", valid))).status).toBe(401);
    mocks.signedInAs = "user_eva";
    mocks.on.clear();
    expect((await createCode(request("POST", valid))).status).toBe(404);
    expect(mocks.createLoginCode).not.toHaveBeenCalled();
  });
});

describe("signing in to the app", () => {
  it("trades code and secret for a ticket of one minute", async () => {
    const answer = await trade(request("POST", login), params);
    expect(await answer.json()).toEqual({
      success: true,
      data: { ticket: "ticket" },
    });
    expect(answer.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.createSignInToken).toHaveBeenCalledWith({
      userId: "user_eva",
      expiresInSeconds: 60,
    });
  });

  it("gives no ticket for a code that is not worth anything", async () => {
    mocks.takeLoginCode.mockResolvedValue(null);
    expect((await trade(request("POST", login), params)).status).toBe(403);
    for (const wrong of [{}, { ...login, verifier: { $ne: "" } }, null]) {
      const answer = await trade(request("POST", wrong), params);
      expect(answer.status).toBe(400);
    }
    expect(mocks.createSignInToken).not.toHaveBeenCalled();
  });

  it("has a limit, and is gone when it is switched off", async () => {
    mocks.allowed = false;
    expect((await trade(request("POST", login), params)).status).toBe(429);
    mocks.on.clear();
    expect((await trade(request("POST", login), params)).status).toBe(404);
    expect(mocks.takeLoginCode).not.toHaveBeenCalled();
  });

  it("writes nothing secret to the log", async () => {
    mocks.createSignInToken.mockRejectedValue(
      Object.assign(new Error(`${login.code} user_eva`), { name: "Clerk" })
    );
    expect((await trade(request("POST", login), params)).status).toBe(500);
    const written = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(written).not.toContain(login.code);
    expect(written).not.toContain("user_eva");
  });
});

describe("the phones", () => {
  const token = "a".repeat(64);

  it("are stored for the signed-in person, whatever the app says", async () => {
    const body = { platform: "ios", token, dbUserId: "db-2" };
    expect((await PUT(request("PUT", body))).status).toBe(200);
    expect(mocks.saveDevice).toHaveBeenCalledWith({
      dbUserId: "db-1",
      platform: "ios",
      token,
    });
  });

  it("are not stored without a login or the switch", async () => {
    const body = { platform: "ios", token };
    mocks.signedInAs = null;
    expect((await PUT(request("PUT", body))).status).toBe(401);
    mocks.signedInAs = "user_eva";
    mocks.on.delete("appPush");
    expect((await PUT(request("PUT", body))).status).toBe(404);
    expect(mocks.saveDevice).not.toHaveBeenCalled();
  });

  it("can be signed off after signing out", async () => {
    mocks.signedInAs = null;
    mocks.on.clear();
    const answer = await DELETE(request("DELETE", { token }), params);
    expect(answer.status).toBe(200);
    expect(mocks.forgetDevice).toHaveBeenCalledWith(token);
  });
});
