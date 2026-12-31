import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * The two addresses anybody can call: the messages of the payment service
 * and the daily run. What they do is tested next to billing/billingRuns.ts.
 */
const { gateway, handleEvent, runDaily } = vi.hoisted(() => ({
  gateway: { current: null as { readEvent: unknown } | null },
  handleEvent: vi.fn(),
  runDaily: vi.fn(),
}));
vi.mock(
  "@com.synergy/frontend-backend-dashboard/billing/currentGateway",
  () => ({ billingGateway: async () => gateway.current })
);
vi.mock("@com.synergy/frontend-backend-dashboard/billing/billingRuns", () => ({
  handleEvent,
  runDaily,
}));
vi.mock("../../../app/[locale]/api/dashboard/_auth", () => ({
  json: (body: unknown, status = 200) => Response.json(body, { status }),
}));

import { BadSignature } from "@com.synergy/frontend-backend-dashboard/billing/gateway";
import { GET as daily } from "../../../app/[locale]/api/dashboard/billing/daily/route";
import { POST as webhook } from "../../../app/[locale]/api/dashboard/billing/webhook/route";

const EVENT = { id: "evt_1", type: "invoice.paid", companyId: "a" };
const BODY = '{ "id":  "evt_1" }';

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  handleEvent.mockReset().mockResolvedValue("done");
  runDaily.mockReset().mockResolvedValue({ settled: 2, failed: 0, left: 0 });
  gateway.current = { readEvent: vi.fn(async () => EVENT) };
});

describe("messages of the payment service", () => {
  const send = () =>
    webhook(
      new NextRequest(
        "https://example.com/at-AT/api/dashboard/billing/webhook",
        {
          method: "POST",
          body: BODY,
          headers: { "stripe-signature": "t=1,v1=x" },
        }
      )
    );

  it("are checked on the text as it came", async () => {
    expect((await send()).status).toBe(200);
    expect(gateway.current?.readEvent).toHaveBeenCalledWith(BODY, "t=1,v1=x");
    expect(handleEvent).toHaveBeenCalledWith(EVENT);
  });

  it("without the right signature do nothing", async () => {
    gateway.current = {
      readEvent: async () => {
        throw new BadSignature();
      },
    };
    expect((await send()).status).toBe(400);
    expect(handleEvent).not.toHaveBeenCalled();
  });

  it("come again if it did not work or nothing is set up", async () => {
    handleEvent.mockRejectedValue(new Error("down"));
    expect((await send()).status).toBe(500);
    gateway.current = null;
    expect((await send()).status).toBe(503);
  });
});

describe("the daily run", () => {
  const call = (authorization?: string) =>
    daily(
      new NextRequest("https://example.com/at-AT/api/dashboard/billing/daily", {
        headers: authorization ? { authorization } : {},
      })
    );

  it("only starts with the secret", async () => {
    vi.stubEnv("CRON_SECRET", "nur-zum-testen");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer falsch")).status).toBe(401);
    expect(runDaily).not.toHaveBeenCalled();
    expect((await call("Bearer nur-zum-testen")).status).toBe(200);
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    expect(runDaily).toHaveBeenCalledTimes(1);
    vi.unstubAllEnvs();
  });

  it("counts as failed if one company could not be settled", async () => {
    vi.stubEnv("CRON_SECRET", "nur-zum-testen");
    runDaily.mockResolvedValue({ settled: 1, failed: 1, left: 0 });
    expect((await call("Bearer nur-zum-testen")).status).toBe(500);
    vi.unstubAllEnvs();
  });
});
