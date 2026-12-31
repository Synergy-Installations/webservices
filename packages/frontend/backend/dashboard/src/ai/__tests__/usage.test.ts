import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../platform/companyContext", async (load) =>
  (
    await import("../../platform/__tests__/operatorByDefault")
  ).operatorByDefault(load)
);
const { rows, updateOne, isFeatureOn } = vi.hoisted(() => ({
  rows: { value: [] as Record<string, unknown>[] },
  updateOne: vi.fn(),
  isFeatureOn: vi.fn(),
}));
vi.mock("../../db/utils/mongodb", () => ({ dbConnect: async () => undefined }));
vi.mock("../../db/models/aiUsage", () => {
  const query = {
    select: () => query,
    lean: async () => rows.value,
  };
  return { default: { find: () => query, updateOne } };
});
vi.mock("../../platform/featureStore", () => ({
  isFeatureOn,
  featureConfig: async () => ({ callsPerMonth: 10 }),
}));

import {
  aiUsageOverview,
  costInMonth,
  databaseMeter,
  monthBefore,
  monthOf,
} from "../usage";

const row = (month: string, feature: string, calls: number) => ({
  month,
  feature,
  calls,
  failed: 1,
  inputTokens: 1000,
  outputTokens: 200,
});

beforeEach(() => {
  rows.value = [];
  updateOne.mockReset().mockResolvedValue({});
  isFeatureOn.mockReset().mockResolvedValue(true);
});

describe("months", () => {
  it("change at midnight in Austria", () => {
    expect(monthOf(new Date("2026-12-31T22:59:00Z"))).toBe("2026-12");
    expect(monthOf(new Date("2026-12-31T23:01:00Z"))).toBe("2027-01");
    expect(monthBefore("2027-01")).toBe("2026-12");
    expect(monthBefore("2027-11")).toBe("2027-10");
  });
});

describe("the monthly limit", () => {
  it("counts all functions together", async () => {
    rows.value = [{ calls: 6 }, { calls: 3 }];
    expect(await databaseMeter.mayCall()).toBe(true);
    rows.value = [{ calls: 6 }, { calls: 4 }];
    expect(await databaseMeter.mayCall()).toBe(false);
    isFeatureOn.mockResolvedValue(false);
    expect(await databaseMeter.mayCall()).toBe(true);
  });

  it("is not used up by visitors of the website", async () => {
    rows.value = [
      { feature: "offerAiDraft", calls: 9 },
      { feature: "websiteAssistant", calls: 500 },
      { feature: "dashboardAssistantCustomers", calls: 50 },
    ];
    expect(await databaseMeter.mayCall()).toBe(true);
    rows.value.push({ feature: "dashboardAssistant", calls: 1 });
    expect(await databaseMeter.mayCall()).toBe(false);
  });
});

describe("costInMonth", () => {
  it("adds up, also rows from before the cost was counted", async () => {
    rows.value = [{ cost: 120 }, {}, { cost: 30 }];
    expect(await costInMonth(["dashboardAssistant"])).toBe(150);
  });
});

describe("record", () => {
  const call = {
    feature: "offerAiDraft",
    ok: false,
    inputTokens: 5,
    cacheWriteTokens: 7,
    cacheReadTokens: 8,
    outputTokens: 6,
    cost: 3,
  };

  it("adds to the month, also if two start it at once", async () => {
    updateOne.mockRejectedValueOnce({ code: 11000 });
    await databaseMeter.record(call);
    expect(updateOne).toHaveBeenCalledTimes(2);
    const [filter, update, options] = updateOne.mock.calls[1];
    expect(filter).toEqual({
      month: monthOf(),
      feature: "offerAiDraft",
    });
    expect(update).toEqual({
      $inc: {
        calls: 1,
        failed: 1,
        inputTokens: 5,
        cacheWriteTokens: 7,
        cacheReadTokens: 8,
        outputTokens: 6,
        cost: 3,
      },
    });
    expect(options).toEqual({ upsert: true });
  });

  it("counts a further round of a question only with its cost", async () => {
    await databaseMeter.record({ ...call, ok: true, followUp: true });
    expect(updateOne.mock.calls[0][1].$inc).toMatchObject({
      calls: 0,
      failed: 0,
      cost: 3,
    });
  });
});

describe("aiUsageOverview", () => {
  it("shows this month and the one before, most calls first", async () => {
    rows.value = [
      row("2027-01", "offerAiDraft", 2),
      row("2027-01", "messagePasteDraft", 5),
      row("2026-12", "goneFunction", 1),
    ];
    const { months, limit } = await aiUsageOverview(
      new Date("2027-01-10T12:00:00Z")
    );
    expect(limit).toBe(10);
    expect(months.map(({ month, calls }) => [month, calls])).toEqual([
      ["2027-01", 7],
      ["2026-12", 1],
    ]);
    expect(months[0].rows.map(({ name }) => name)).toEqual([
      "Nachricht einfügen mit Claude",
      "Angebot mit Claude vorbereiten",
    ]);
    expect(months[1].rows[0].name).toBe("goneFunction");
  });

  it("shows the cost where it was counted, old rows stay readable", async () => {
    rows.value = [
      {
        ...row("2027-01", "websiteAssistant", 8),
        cacheWriteTokens: 300,
        cacheReadTokens: 4000,
        cost: 90,
      },
      row("2027-01", "offerAiDraft", 2),
      row("2026-12", "offerAiDraft", 3),
    ];
    const { months, limitCalls } = await aiUsageOverview(
      new Date("2027-01-10T12:00:00Z")
    );
    expect(limitCalls).toBe(2);
    expect(months.map(({ cost }) => cost)).toEqual([90, null]);
    expect(months[0].rows.map(({ tokens, cost }) => [tokens, cost])).toEqual([
      [5500, 90],
      [1200, null],
    ]);
  });
});
