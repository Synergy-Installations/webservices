/**
 * Runs of „Abläufe“ in the database, in the company of the frame. Whoever
 * works on one holds it with a `lease`, and every change asks for it: if a
 * person has stopped the run meanwhile, or another program took over, the
 * change does not happen and the work ends (`LostRun`). Server only.
 */
import { randomUUID } from "node:crypto";
import ProcessRun, {
  type ProcessCard,
  type ProcessRunInterface,
} from "../db/models/processRun";
import ProcessStep, {
  type ProcessDeed,
  type ProcessStepInterface,
} from "../db/models/processStep";
import { todayInVienna } from "../platform/inputs";
import type { Block } from "./blocks";
import type { Process } from "./process";
import {
  emptyFacts,
  LIVE_STATES,
  type RunFacts,
  type RunState,
  type RunWait,
  type StepState,
} from "./run";
import { viennaTime } from "./time";

export type StoredRun = ProcessRunInterface;
export type StoredStep = ProcessStepInterface;

/** Longer than any piece of work takes: after that nobody is at it. */
const LEASE_MS = 7 * 60_000;

export const isDuplicate = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === 11000;

/** Somebody else has it, or it was stopped. */
export class LostRun extends Error {
  constructor() {
    super("The run was taken over or stopped");
    this.name = "LostRun";
  }
}

const liveKeyOf = (processId: string, submitId: string | null) =>
  submitId ? `${processId}:${submitId}` : null;

export interface NewRun {
  process: Pick<Process, "id" | "name" | "version" | "blocks">;
  occasion: string;
  submitId: string | null;
  startedBy?: string | null;
  chain?: readonly string[];
  inputs?: Record<string, string>;
  isAfterClosing?: boolean;
  /** There is no room right now. */
  isQueued?: boolean;
  /** Why it does not run although it should. */
  held?: string;
  now: Date;
}

/** Null: it had this occasion before, or is going on in this project. */
export async function createRun(input: NewRun): Promise<string | null> {
  const { process, submitId, now, held } = input;
  const liveKey = held ? null : liveKeyOf(process.id, submitId);
  const first = process.blocks[0]?.id ?? null;
  try {
    const doc = await ProcessRun.create({
      processId: process.id,
      name: process.name,
      version: process.version,
      blocks: process.blocks,
      occasion: input.occasion,
      ...(liveKey ? { liveKey } : {}),
      submitId,
      startedBy: input.startedBy ?? null,
      chain: [...(input.chain ?? [])],
      state: held ? "held" : input.isQueued ? "queued" : "running",
      blockId: held ? null : first,
      wait: null,
      // If nobody gets to it right away, the hourly run does.
      dueAt: held ? null : now,
      busyUntil: null,
      lease: "",
      facts: emptyFacts(now, input.inputs),
      cards: [],
      cost: 0,
      isAfterClosing: !!input.isAfterClosing,
      note: held ?? "",
      startedAt: now,
      endedAt: held ? now : null,
    });
    return String(doc._id);
  } catch (error) {
    if (isDuplicate(error)) return null;
    throw error;
  }
}

export const findRun = (runId: string): Promise<StoredRun | null> =>
  ProcessRun.findOne({ _id: runId }).lean<StoredRun>();

/** How many are on their way, without those that wait for a place. */
export const runningNow = (): Promise<number> =>
  ProcessRun.countDocuments({
    state: { $in: LIVE_STATES.filter((state) => state !== "queued") },
  });

/** Takes the run; null if somebody else is at it or it does not go on. */
export async function takeRun(
  runId: string,
  now: Date
): Promise<StoredRun | null> {
  return ProcessRun.findOneAndUpdate(
    {
      _id: runId,
      state: { $in: ["queued", "running", "waiting"] },
      $or: [{ busyUntil: null }, { busyUntil: { $lt: now } }],
    },
    {
      $set: {
        lease: randomUUID(),
        busyUntil: new Date(now.getTime() + LEASE_MS),
      },
    },
    { new: true }
  ).lean<StoredRun>();
}

export interface RunChange {
  state?: RunState;
  blockId?: string | null;
  wait?: RunWait | null;
  dueAt?: Date | null;
  facts?: RunFacts;
  isAfterClosing?: boolean;
  note?: string;
  cards?: ProcessCard[];
}

/** Changes it while it is held, and holds it longer. */
export async function saveRun(
  run: StoredRun,
  change: RunChange,
  now: Date
): Promise<StoredRun> {
  const isOver =
    !!change.state &&
    !(LIVE_STATES as readonly RunState[]).includes(change.state);
  const next = await ProcessRun.findOneAndUpdate(
    {
      _id: run._id,
      lease: run.lease,
      state: { $in: ["queued", "running", "waiting"] },
    },
    {
      $set: {
        ...change,
        busyUntil: new Date(now.getTime() + LEASE_MS),
        ...(isOver ? { endedAt: now, dueAt: null, wait: null } : {}),
      },
      ...(isOver ? { $unset: { liveKey: 1 } } : {}),
    },
    { new: true }
  ).lean<StoredRun>();
  if (!next) throw new LostRun();
  return next;
}

export const releaseRun = (run: StoredRun): Promise<unknown> =>
  ProcessRun.updateOne(
    { _id: run._id, lease: run.lease },
    { $set: { busyUntil: null, lease: "" } }
  );

export const addCost = (run: StoredRun, cost: number): Promise<unknown> =>
  cost > 0
    ? ProcessRun.updateOne({ _id: run._id }, { $inc: { cost } })
    : Promise.resolve();

// --- Blocks --------------------------------------------------------------

const stepOf = (run: StoredRun, blockId: string) => ({
  runId: run._id,
  blockId,
});

export const findStep = (
  run: StoredRun,
  blockId: string
): Promise<StoredStep | null> =>
  ProcessStep.findOne(stepOf(run, blockId)).lean<StoredStep>();

/** `isNew`: nobody has been here before. */
export async function openStep(
  run: StoredRun,
  block: Block,
  now: Date
): Promise<{ step: StoredStep; isNew: boolean }> {
  try {
    const doc = await ProcessStep.create({
      ...stepOf(run, block.id),
      processId: run.processId,
      submitId: run.submitId,
      kind: block.kind,
      state: "running",
      tries: 1,
      at: now,
      endedAt: null,
      text: "",
      deeds: [],
      cost: 0,
    });
    return { step: doc.toObject() as unknown as StoredStep, isNew: true };
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    const step = await findStep(run, block.id);
    if (!step) throw error;
    return { step, isNew: false };
  }
}

export const tryStepAgain = (
  run: StoredRun,
  blockId: string,
  now: Date,
  /** A person wants it: the tries begin again. */
  fromTheStart = false
): Promise<unknown> =>
  ProcessStep.updateOne(stepOf(run, blockId), {
    $set: {
      state: "running",
      at: now,
      endedAt: null,
      ...(fromTheStart ? { tries: 1 } : {}),
    },
    ...(fromTheStart ? {} : { $inc: { tries: 1 } }),
  });

export const closeStep = (
  run: Pick<StoredRun, "_id">,
  blockId: string,
  state: StepState,
  text: string,
  now: Date
): Promise<unknown> =>
  ProcessStep.updateOne(
    { runId: run._id, blockId, state: { $in: ["running", "failed"] } },
    { $set: { state, text, endedAt: now } }
  );

/** Notes what is about to be done. False: it was done before. */
export async function claimDeed(
  run: StoredRun,
  blockId: string,
  deed: Pick<ProcessDeed, "key" | "text" | "why">,
  now: Date
): Promise<boolean> {
  const { modifiedCount } = await ProcessStep.updateOne(
    { ...stepOf(run, blockId), "deeds.key": { $ne: deed.key } },
    {
      $push: {
        deeds: { ...deed, at: now, undo: null, undoneAt: null },
      },
    }
  );
  return modifiedCount > 0;
}

export const finishDeed = (
  run: Pick<StoredRun, "_id">,
  blockId: string,
  key: string,
  set: Partial<Pick<ProcessDeed, "text" | "undo">>
): Promise<unknown> =>
  ProcessStep.updateOne(
    { runId: run._id, blockId, "deeds.key": key },
    {
      $set: Object.fromEntries(
        Object.entries(set).map(([field, value]) => [`deeds.$.${field}`, value])
      ),
    }
  );

export const dropDeed = (
  run: Pick<StoredRun, "_id">,
  blockId: string,
  key: string
): Promise<unknown> =>
  ProcessStep.updateOne(
    { runId: run._id, blockId },
    { $pull: { deeds: { key } } }
  );

export const addStepCost = (
  run: StoredRun,
  blockId: string,
  cost: number
): Promise<unknown> =>
  cost > 0
    ? ProcessStep.updateOne(stepOf(run, blockId), { $inc: { cost } })
    : Promise.resolve();

/** What „Abläufe“ did today, for the cap of the company. */
export const actionsToday = (now: Date): Promise<number> =>
  ProcessStep.countDocuments({
    at: { $gte: viennaTime(todayInVienna(now), 0) },
    kind: { $in: ["action", "assistant"] },
  });
