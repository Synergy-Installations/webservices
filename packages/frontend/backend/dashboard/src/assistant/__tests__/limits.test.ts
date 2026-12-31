import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { state } = vi.hoisted(() => ({
  state: { on: true, cost: 0, mayCall: true, down: false, room: true },
}));
vi.mock("../../billing/limits", () => ({
  requireRoom: async (room: string) =>
    room === "assistant" && !state.room ? { error: "Voll." } : null,
}));
vi.mock("../../platform/featureStore", () => ({
  isFeatureOn: async () => state.on,
  featureConfig: async () => ({
    questionsPerDay: 2,
    answersPerHour: 2,
    answersPerDay: 3,
    dollarsPerMonth: 20,
  }),
}));
vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);
vi.mock("../../ai/usage", () => ({
  costInMonth: async () => {
    if (state.down) throw new Error("down");
    return state.cost;
  },
  databaseMeter: { mayCall: async () => state.mayCall },
}));

import { runAsCompany } from "../../platform/companyContext";
import {
  clearWebsiteStatus,
  isWebsiteAssistantOpen,
  mayAnswerVisitor,
  mayAskInDashboard,
} from "../limits";

const counters = new Map<string, number>();
const countHit = async (id: string) => {
  counters.set(id, (counters.get(id) ?? 0) + 1);
  return counters.get(id)!;
};
const from = (ip: string) => new Headers({ "x-real-ip": ip });

beforeEach(() => {
  counters.clear();
  clearWebsiteStatus();
  Object.assign(state, {
    on: true,
    cost: 0,
    mayCall: true,
    down: false,
    room: true,
  });
  vi.stubEnv("ANTHROPIC_API_KEY", "test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the office", () => {
  const ask = (over = {}, now?: number) =>
    mayAskInDashboard(
      { feature: "dashboardAssistant", ownerId: "anna", isNew: true, ...over },
      { countHit, now }
    );

  it("may ask so many questions a day, going on is free", async () => {
    const now = Date.parse("2027-01-04T10:00:00Z");
    expect(await ask({}, now)).toBe(true);
    expect(await ask({ isNew: false }, now)).toBe(true);
    expect(await ask({}, now)).toBe(true);
    expect(await ask({}, now)).toBe(false);
    expect(await ask({ ownerId: "eva" }, now)).toBe(true);
    // Midnight in Austria.
    expect(await ask({}, Date.parse("2027-01-04T23:30:00Z"))).toBe(true);
  });

  it("stops at the monthly amount, also halfway", async () => {
    state.cost = 20_000;
    expect(await ask({ isNew: false })).toBe(false);
  });

  it("keeps to the limit for Claude; the others have their own", async () => {
    state.mayCall = false;
    expect(await ask()).toBe(false);
    expect(await ask({ feature: "dashboardAssistantCustomers" })).toBe(true);
    state.on = false;
    expect(await ask({ feature: "dashboardAssistantCustomers" })).toBe(false);
  });

  it("nobody asks more than the subscription of the company allows", async () => {
    state.room = false;
    expect(await ask({ isNew: false })).toBe(false);
    expect(await ask({ feature: "dashboardAssistantCustomers" })).toBe(false);
  });
});

describe("visitors", () => {
  const visit = (ip: string) => mayAnswerVisitor(from(ip), { countHit });

  it("have a limit each and one together", async () => {
    expect(await visit("192.0.2.1")).toBe(true);
    expect(await visit("192.0.2.1")).toBe(true);
    expect(await visit("192.0.2.1")).toBe(false);
    expect(await visit("192.0.2.2")).toBe(true);
    expect(await visit("192.0.2.3")).toBe(false);
    expect(Array.from(counters.keys()).join()).not.toContain("192.0.2");
  });

  it("are not let in without the database, budget or switch", async () => {
    state.cost = 20_000;
    expect(await visit("192.0.2.1")).toBe(false);
    state.cost = 0;
    state.down = true;
    expect(await visit("192.0.2.1")).toBe(false);
    state.down = false;
    state.on = false;
    expect(await visit("192.0.2.1")).toBe(false);
    expect(counters.size).toBe(0);
  });

  it("are at our website, not under the address of another company", async () => {
    await runAsCompany("holz", async () => {
      expect(await visit("192.0.2.1")).toBe(false);
      expect(await isWebsiteAssistantOpen({ readCount: async () => 0 })).toBe(
        false
      );
    });
    expect(await isWebsiteAssistantOpen({ readCount: async () => 0 })).toBe(
      true
    );
  });

  it("only see the button if there is an answer behind it", async () => {
    const open = (count: number, now: number) =>
      isWebsiteAssistantOpen({ now, readCount: async () => count });
    expect(await open(0, 0)).toBe(true);
    // Remembered for a minute.
    expect(await open(3, 30_000)).toBe(true);
    expect(await open(3, 61_000)).toBe(false);
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await open(0, 200_000)).toBe(false);
  });
});
