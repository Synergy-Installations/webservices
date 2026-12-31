import { beforeEach, describe, expect, it, vi } from "vitest";
import { currentCompanyId, runAsCompany } from "../companyContext";
import type { PlatformEvent } from "../eventNames";
import type { EventReceiver } from "../eventReceivers";
import type { FeatureKey } from "../features";

const { receivers, on, noted } = vi.hoisted(() => ({
  receivers: [] as unknown[],
  on: new Set<string>(),
  noted: [] as unknown[][],
}));
vi.mock("../eventReceivers", () => ({ EVENT_RECEIVERS: receivers }));
vi.mock("../featureStore", () => ({
  isFeatureOn: async (key: FeatureKey) => on.has(key),
}));
vi.mock("../../closing/noteFailure", () => ({
  noteFailure: async (...args: unknown[]) => void noted.push(args),
}));

import { emitEvent } from "../events";

const COMPANY = "a".repeat(24);
const about = { submitId: "submit-1", byUserId: "user-1" };
const inCompany = <T>(work: () => Promise<T>) => runAsCompany(COMPANY, work);

let got: PlatformEvent[];
const receiver = (over: Partial<EventReceiver> = {}): EventReceiver => ({
  name: "test",
  events: "all",
  receive: async (event) => void got.push(event),
  ...over,
});

beforeEach(() => {
  got = [];
  receivers.length = 0;
  noted.length = 0;
  on.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("emitEvent", () => {
  it("does nothing while nobody listens, also without a company", async () => {
    await expect(emitEvent("projectClosed", about)).resolves.toBeUndefined();
  });

  it("says what happened, where and by whom", async () => {
    receivers.push(receiver());
    await inCompany(() =>
      emitEvent("offerAccepted", { ...about, offerId: "offer-1" })
    );
    expect(got).toEqual([
      {
        ...about,
        name: "offerAccepted",
        offerId: "offer-1",
        companyId: COMPANY,
        at: expect.any(Date),
      },
    ]);
  });

  it("reaches only those who asked for it and are switched on", async () => {
    receivers.push(
      receiver({ events: ["taskDone"] }),
      receiver({ feature: "automations" })
    );
    const close = () => inCompany(() => emitEvent("projectClosed", about));
    await close();
    expect(got).toEqual([]);
    on.add("automations");
    await close();
    expect(got).toHaveLength(1);
  });

  it("runs the receivers in the company it happened in", async () => {
    let company = "";
    receivers.push(
      receiver({
        receive: async () => {
          await new Promise((done) => setTimeout(done, 1));
          company = currentCompanyId();
        },
      })
    );
    await inCompany(() => emitEvent("projectClosed", about));
    expect(company).toBe(COMPANY);
  });

  it("a receiver that fails disturbs nobody and is noted", async () => {
    receivers.push(
      receiver({ receive: () => Promise.reject(new Error("broken")) }),
      receiver({
        receive: () => {
          throw new Error("broken at once");
        },
      }),
      receiver()
    );
    await inCompany(() => emitEvent("projectClosed", about));
    expect(got).toHaveLength(1);
    expect(noted.map(([kind, , submitId]) => [kind, submitId])).toEqual([
      ["event", "submit-1"],
      ["event", "submit-1"],
    ]);
  });

  it("does not wait forever", async () => {
    vi.useFakeTimers();
    try {
      receivers.push(receiver({ receive: () => new Promise(() => {}) }));
      const sent = inCompany(() => emitEvent("projectClosed", about));
      await vi.advanceTimersByTimeAsync(10_000);
      await expect(sent).resolves.toBeUndefined();
      expect(noted).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
