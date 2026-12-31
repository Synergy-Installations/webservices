/**
 * Counts the calls to Claude per month and function, with tokens and cost,
 * and keeps to the monthly limit of the settings page (`aiLimit`). Server
 * only. Never stores content.
 */
import AiUsage from "../db/models/aiUsage";
import {
  featureDefinition,
  type FeatureKey,
  isFeatureKey,
} from "../platform/features";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { TENANT_ID } from "../platform/tenant";
import type { AiTokens } from "./prices";

export interface AiCall extends AiTokens {
  feature: string;
  /** Did it bring a usable answer? */
  ok: boolean;
  /**
   * A further round of the same question, as the assistants need them after
   * looking something up: it costs, but is no call of its own.
   */
  followUp?: boolean;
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

/**
 * `aiLimit` is for the functions of the office. Who else asks has limits of
 * their own (assistant/limits.ts), so visitors cannot use up the office's.
 */
const OWN_LIMITS: readonly string[] = [
  "websiteAssistant",
  "dashboardAssistantCrew",
  "dashboardAssistantCustomers",
  "dashboardAssistantPartners",
] satisfies FeatureKey[];

async function connect(): Promise<void> {
  const { dbConnect } = await import("../db/utils/mongodb");
  await dbConnect();
}

const officeCalls = (rows: { feature: string; calls: number }[]): number =>
  rows
    .filter((row) => !OWN_LIMITS.includes(row.feature))
    .reduce((sum, row) => sum + (row.calls ?? 0), 0);

/** Calls that count towards `aiLimit`. */
export async function callsInMonth(month: string = monthOf()): Promise<number> {
  await connect();
  const rows = await AiUsage.find({ tenantId: TENANT_ID, month })
    .select({ feature: 1, calls: 1 })
    .lean<{ feature: string; calls: number }[]>();
  return officeCalls(rows);
}

/** What these functions have cost this month, in tenths of a cent. */
export async function costInMonth(
  features: readonly FeatureKey[],
  month: string = monthOf()
): Promise<number> {
  await connect();
  const rows = await AiUsage.find({
    tenantId: TENANT_ID,
    month,
    feature: { $in: [...features] },
  })
    .select({ cost: 1 })
    .lean<{ cost?: number }[]>();
  return rows.reduce((sum, row) => sum + (row.cost ?? 0), 0);
}

/** Reads and counts in the database. */
export const databaseMeter: AiMeter = {
  async mayCall() {
    if (!(await isFeatureOn("aiLimit"))) return true;
    const { callsPerMonth } = await featureConfig("aiLimit");
    return (await callsInMonth()) < callsPerMonth;
  },
  async record({ feature, ok, followUp, ...spent }) {
    await connect();
    const count = () =>
      AiUsage.updateOne(
        { tenantId: TENANT_ID, month: monthOf(), feature },
        {
          $inc: {
            calls: followUp ? 0 : 1,
            failed: ok ? 0 : 1,
            inputTokens: spent.inputTokens,
            cacheWriteTokens: spent.cacheWriteTokens,
            cacheReadTokens: spent.cacheReadTokens,
            outputTokens: spent.outputTokens,
            cost: spent.cost,
          },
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
  /** All that was read and written, from the cache too. */
  tokens: number;
  /** In tenths of a cent; null if it was not counted yet. */
  cost: number | null;
}

/** As stored; the rows from before the cost was counted lack three fields. */
interface StoredRow {
  month: string;
  feature: string;
  calls: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens?: number;
  cacheReadTokens?: number;
  cost?: number;
}

export interface AiUsageMonth {
  month: string;
  calls: number;
  /** In tenths of a cent; null if nothing is known. */
  cost: number | null;
  /** Most calls first. */
  rows: AiUsageRow[];
}

export interface AiUsageOverview {
  /** This month and the one before. */
  months: AiUsageMonth[];
  /** Calls allowed per month; null without a limit. */
  limit: number | null;
  /** Calls of this month that count towards the limit. */
  limitCalls: number;
}

/** The sum of what is known; null if nothing is. */
const knownCost = (rows: { cost: number | null }[]): number | null =>
  rows.reduce<number | null>(
    (sum, { cost }) => (cost === null ? sum : (sum ?? 0) + cost),
    null
  );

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
  }).lean<StoredRow[]>();
  return {
    limitCalls: officeCalls(rows.filter((row) => row.month === month)),
    limit: (await isFeatureOn("aiLimit"))
      ? (await featureConfig("aiLimit")).callsPerMonth
      : null,
    months: months.map((key) => {
      const own = rows
        .filter((row) => row.month === key)
        .map((row) => ({
          feature: row.feature,
          name: isFeatureKey(row.feature)
            ? featureDefinition(row.feature).name
            : row.feature,
          calls: row.calls,
          failed: row.failed,
          tokens:
            row.inputTokens +
            (row.cacheWriteTokens ?? 0) +
            (row.cacheReadTokens ?? 0) +
            row.outputTokens,
          cost: row.cost ?? null,
        }))
        .sort((a, b) => b.calls - a.calls);
      return {
        month: key,
        calls: own.reduce((sum, row) => sum + row.calls, 0),
        cost: knownCost(own),
        rows: own,
      };
    }),
  };
}
