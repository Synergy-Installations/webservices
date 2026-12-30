/**
 * Counts the calls to Claude per month and function, and keeps to the monthly
 * limit of the settings page (`aiLimit`). Server only. Never stores content.
 */
import AiUsage from "../db/models/aiUsage";
import { featureDefinition, isFeatureKey } from "../platform/features";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { TENANT_ID } from "../platform/tenant";

export interface AiCall {
  feature: string;
  /** Did it bring a usable answer? */
  ok: boolean;
  inputTokens: number;
  outputTokens: number;
}

export interface AiMeter {
  /** May Claude be asked once more this month? */
  mayCall(): Promise<boolean>;
  record(call: AiCall): Promise<void>;
}

/** "2027-01" in Austria. */
export const monthOf = (now: Date = new Date()): string =>
  todayInVienna(now).slice(0, 7);

/** "2027-01" → "2026-12" */
export function monthBefore(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return number === 1
    ? `${year - 1}-12`
    : `${year}-${String(number - 1).padStart(2, "0")}`;
}

async function connect(): Promise<void> {
  const { dbConnect } = await import("../db/utils/mongodb");
  await dbConnect();
}

export async function callsInMonth(month: string = monthOf()): Promise<number> {
  await connect();
  const rows = await AiUsage.find({ tenantId: TENANT_ID, month })
    .select({ calls: 1 })
    .lean<{ calls: number }[]>();
  return rows.reduce((sum, row) => sum + (row.calls ?? 0), 0);
}

/** Reads and counts in the database. */
export const databaseMeter: AiMeter = {
  async mayCall() {
    if (!(await isFeatureOn("aiLimit"))) return true;
    const { callsPerMonth } = await featureConfig("aiLimit");
    return (await callsInMonth()) < callsPerMonth;
  },
  async record({ feature, ok, inputTokens, outputTokens }) {
    await connect();
    const count = () =>
      AiUsage.updateOne(
        { tenantId: TENANT_ID, month: monthOf(), feature },
        {
          $inc: { calls: 1, failed: ok ? 0 : 1, inputTokens, outputTokens },
        },
        { upsert: true }
      );
    try {
      await count();
    } catch (error) {
      // Two first calls of a month at once: the row is there now.
      if ((error as { code?: number } | null)?.code !== 11000) throw error;
      await count();
    }
  },
};

export interface AiUsageRow {
  feature: string;
  name: string;
  calls: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
}

export interface AiUsageMonth {
  month: string;
  calls: number;
  /** Most calls first. */
  rows: AiUsageRow[];
}

export interface AiUsageOverview {
  /** This month and the one before. */
  months: AiUsageMonth[];
  /** Calls allowed per month; null without a limit. */
  limit: number | null;
}

/** For the settings page. */
export async function aiUsageOverview(
  now: Date = new Date()
): Promise<AiUsageOverview> {
  await connect();
  const month = monthOf(now);
  const months = [month, monthBefore(month)];
  const rows = await AiUsage.find({
    tenantId: TENANT_ID,
    month: { $in: months },
  }).lean<(Omit<AiUsageRow, "name"> & { month: string })[]>();
  return {
    limit: (await isFeatureOn("aiLimit"))
      ? (await featureConfig("aiLimit")).callsPerMonth
      : null,
    months: months.map((key) => {
      const own = rows
        .filter((row) => row.month === key)
        .map(({ feature, calls, failed, inputTokens, outputTokens }) => ({
          feature,
          name: isFeatureKey(feature)
            ? featureDefinition(feature).name
            : feature,
          calls,
          failed,
          inputTokens,
          outputTokens,
        }))
        .sort((a, b) => b.calls - a.calls);
      return {
        month: key,
        calls: own.reduce((sum, row) => sum + row.calls, 0),
        rows: own,
      };
    }),
  };
}
