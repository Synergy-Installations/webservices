import { describe, expect, it } from "vitest";
import {
  isLiveWebsite,
  isSimulationAllowed,
  SERVICE_PROBLEMS,
  serviceAccess,
} from "../stripeAccess";

// Not keys, only their beginnings.
const LIVE = "sk_live_nurZumTesten";
const TEST = "sk_test_nurZumTesten";
const WEBSITE = { VERCEL_ENV: "production", NODE_ENV: "production" };
const PREVIEW = { VERCEL_ENV: "preview", NODE_ENV: "production" };
const COMPUTER = { NODE_ENV: "development" };

describe("which key may be used where", () => {
  it.each([LIVE, "rk_live_nurZumTesten"])("%s only on the website", (key) => {
    expect(serviceAccess({ ...WEBSITE, STRIPE_SECRET_KEY: key })).toMatchObject(
      { kind: "stripe", mode: "live" }
    );
    for (const place of [
      PREVIEW,
      COMPUTER,
      {},
      { VERCEL_ENV: "production", NODE_ENV: "development" },
      { NODE_ENV: "production" },
    ]) {
      const access = serviceAccess({ ...place, STRIPE_SECRET_KEY: key });
      expect(access).toEqual({ kind: "none", problem: "liveOutside" });
      expect(JSON.stringify(access)).not.toContain(key);
    }
  });

  it("a test key everywhere", () => {
    for (const place of [WEBSITE, PREVIEW, COMPUTER]) {
      expect(
        serviceAccess({ ...place, STRIPE_SECRET_KEY: ` ${TEST} ` })
      ).toEqual({ kind: "stripe", mode: "test", key: TEST });
    }
  });

  it("none, or something else, means no service", () => {
    expect(serviceAccess(WEBSITE)).toEqual({
      kind: "none",
      problem: "missing",
    });
    expect(
      serviceAccess({ ...COMPUTER, STRIPE_SECRET_KEY: "pk_test_oeffentlich" })
    ).toEqual({ kind: "none", problem: "unknown" });
    expect(Object.keys(SERVICE_PROBLEMS).sort()).toEqual([
      "liveOutside",
      "missing",
      "unknown",
    ]);
  });
});

describe("the simulated service", () => {
  it("only where it was asked for, and never on the website", () => {
    expect(serviceAccess({ ...COMPUTER, BILLING_SIMULATED: "1" })).toEqual({
      kind: "simulated",
    });
    expect(serviceAccess(COMPUTER)).toMatchObject({ kind: "none" });
    for (const place of [WEBSITE, PREVIEW, { NODE_ENV: "production" }]) {
      expect(isSimulationAllowed({ ...place, BILLING_SIMULATED: "1" })).toBe(
        false
      );
    }
    expect(isLiveWebsite(PREVIEW)).toBe(false);
  });
});
