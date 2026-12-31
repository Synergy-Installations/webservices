import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../companyContext", async (load) =>
  (await import("./operatorByDefault")).operatorByDefault(load)
);
const { find, updateOne } = vi.hoisted(() => ({
  find: vi.fn(),
  updateOne: vi.fn(),
}));
vi.mock("../../db/utils/mongodb", () => ({ dbConnect: async () => undefined }));
vi.mock("../../db/models/featureSettings", () => ({
  FEATURE_SETTINGS_ID: "features",
  default: { findById: () => ({ lean: find }), updateOne },
}));

import {
  clearFeatureCache,
  featureConfig,
  isFeatureOn,
  saveFeatures,
} from "../featureStore";

beforeEach(() => {
  clearFeatureCache();
  find.mockReset().mockResolvedValue(null);
  updateOne.mockReset().mockResolvedValue({});
  vi.useRealTimers();
});

describe("isFeatureOn", () => {
  it("asks the database once in half a minute", async () => {
    vi.useFakeTimers();
    find.mockResolvedValue({ features: { offers: { on: true } } });
    expect(await isFeatureOn("offers")).toBe(true);
    expect(await isFeatureOn("dealers")).toBe(false);
    expect(find).toHaveBeenCalledTimes(1);

    find.mockResolvedValue({ features: {} });
    vi.advanceTimersByTime(31_000);
    expect(await isFeatureOn("offers")).toBe(false);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it("keeps the last state, else the standard, if the database is down", async () => {
    vi.useFakeTimers();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    find.mockRejectedValue(new Error("down"));
    expect(await isFeatureOn("pvConfigurator")).toBe(true);
    expect(await isFeatureOn("offers")).toBe(false);

    find.mockResolvedValue({ features: { offers: { on: true } } });
    expect(await isFeatureOn("offers")).toBe(true);
    vi.advanceTimersByTime(31_000);
    find.mockRejectedValue(new Error("down"));
    expect(await isFeatureOn("offers")).toBe(true);
    log.mockRestore();
  });
});

describe("saveFeatures", () => {
  it("writes only what changed and counts at once", async () => {
    expect(await isFeatureOn("bookingMails")).toBe(true);
    const changes = await saveFeatures({
      bookingMails: { on: false, config: {} },
      equipment: { on: false, config: {} },
    });
    expect(changes).toEqual([
      { key: "E-Mails zum Montagetermin", before: true, after: false },
    ]);
    const [filter, update, options] = updateOne.mock.calls[0];
    expect(filter).toEqual({ _id: "features" });
    expect(Object.keys(update.$set).sort()).toEqual([
      "features.bookingMails",
      "updatedAt",
    ]);
    expect(options).toEqual({ upsert: true });

    find.mockResolvedValue({ features: { bookingMails: { on: false } } });
    expect(await isFeatureOn("bookingMails")).toBe(false);
  });

  it("writes nothing if nothing changed", async () => {
    expect(
      await saveFeatures({ offerAiDraft: { on: false, config: {} } })
    ).toEqual([]);
    expect(updateOne).not.toHaveBeenCalled();
  });
});

describe("featureConfig", () => {
  it("has the values of the function", async () => {
    find.mockResolvedValue({
      features: { bookingHold: { on: true, config: { holdDays: 14 } } },
    });
    const { holdDays, reminderDaysBefore } = await featureConfig("bookingHold");
    expect([holdDays, reminderDaysBefore]).toEqual([14, 2]);
  });
});
