/**
 * What the company of the frame uses of its limits. Server only. Counted
 * only when somebody asks, and kept for some minutes where it is expensive.
 */
import AiUsage from "../db/models/aiUsage";
import Asset from "../db/models/asset";
import Message from "../db/models/message";
import ProjectClosing from "../db/models/projectClosing";
import Step from "../db/models/step";
import Submit, { NOT_SAMPLE } from "../db/models/submit";
import { countForms } from "../forms/formStore";
import { listMembers } from "../platform/companyMembers";
import { featureConfig } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import { PerCompany } from "../platform/perCompany";
import { connect } from "./planStore";
import { type Room, ROOM_KEYS } from "./rooms";

/** Adds up the sizes of the files, wherever they hang. */
async function countBytes(): Promise<number> {
  const inList = { $sum: "$assets.size" };
  const sums = await Promise.all(
    [
      { model: Asset, size: "$asset.size" },
      { model: Step, size: inList },
      { model: Message, size: inList },
      { model: Submit, size: inList },
    ].map(({ model, size }) =>
      model.aggregate<{ bytes: number }>([
        { $group: { _id: null, bytes: { $sum: size } } },
      ])
    )
  );
  return sums.reduce((sum, [row]) => sum + (row?.bytes ?? 0), 0);
}

const BYTES_TTL_MS = 5 * 60_000;
const bytes = new PerCompany<{ value: number; at: number }>();

async function usedBytes(): Promise<number> {
  const known = bytes.get();
  if (known && Date.now() - known.at < BYTES_TTL_MS) return known.value;
  const value = await countBytes();
  bytes.set({ value, at: Date.now() });
  return value;
}

/** An upload was allowed: it counts until the files are counted again. */
export function noteUpload(size: number): void {
  const known = bytes.get();
  if (known) bytes.set({ ...known, value: known.value + size });
}

/** Closed projects stay for ever and take no room. */
async function openProjects(): Promise<number> {
  const [all, closed] = await Promise.all([
    Submit.countDocuments(NOT_SAMPLE),
    ProjectClosing.countDocuments({ closedAt: { $ne: null } }),
  ]);
  return Math.max(0, all - closed);
}

/**
 * What was sent before costs less when it is sent again, and a little more
 * the first time: parts of the price for new text (ai/prices.ts).
 */
const CACHE_WRITE = 1.25;
const CACHE_READ = 0.05;

/** Estimated from the length of the texts; the exact sum only Claude knows. */
async function assistantDollars(): Promise<number> {
  const rows = await AiUsage.find({
    month: todayInVienna().slice(0, 7),
  }).lean<
    {
      inputTokens?: number;
      cacheWriteTokens?: number;
      cacheReadTokens?: number;
      outputTokens?: number;
    }[]
  >();
  const { inputDollars, outputDollars } = await featureConfig("subscriptions");
  const dollars = rows.reduce(
    (sum, row) =>
      sum +
      (((row.inputTokens ?? 0) +
        (row.cacheWriteTokens ?? 0) * CACHE_WRITE +
        (row.cacheReadTokens ?? 0) * CACHE_READ) *
        inputDollars +
        (row.outputTokens ?? 0) * outputDollars) /
        1_000_000,
    0
  );
  return Math.round(dollars * 100) / 100;
}

const COUNTERS: Record<Room, () => Promise<number>> = {
  users: async () => (await listMembers()).length,
  projects: openProjects,
  storage: usedBytes,
  questionnaires: countForms,
  assistant: assistantDollars,
};

export async function usedOf(room: Room): Promise<number> {
  await connect();
  return COUNTERS[room]();
}

export async function usedOfAll(): Promise<Record<Room, number>> {
  await connect();
  const counts = await Promise.all(ROOM_KEYS.map((room) => COUNTERS[room]()));
  return Object.fromEntries(
    ROOM_KEYS.map((room, index) => [room, counts[index]])
  ) as Record<Room, number>;
}
