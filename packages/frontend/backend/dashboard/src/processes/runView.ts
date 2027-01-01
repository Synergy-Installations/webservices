/**
 * Runs as the page of a project and „Protokoll“ show them. Server only.
 *
 * The texts of a block are written here and not sent along as they are
 * stored: an address of another program or an instruction is for admins.
 */
import { SUBMIT_HEADING_FIELDS, submitHeading } from "../auth/invitations";
import ProcessRun, { type ProcessCard } from "../db/models/processRun";
import ProcessStep, {
  type ProcessStepInterface,
} from "../db/models/processStep";
import Submit from "../db/models/submit";
import { say } from "../language/serverLanguage";
import { loadSetup } from "../builder/setupStore";
import { type ActLine, actLines, actWords } from "./acts";
import { type BlockKind, blockWords, type ProcessNames } from "./blocks";
import {
  type CardState,
  isLive,
  LIVE_STATES,
  type RunState,
  type StepState,
  type WaitFor,
} from "./run";
import type { StoredRun } from "./runStore";
import { namesFor } from "./serverNames";
import { findBlock } from "./tree";

export interface DeedView {
  key: string;
  text: string;
  /** In one sentence, by the assistant. */
  why: string;
  mayUndo: boolean;
  isUndone: boolean;
}
export interface StepView {
  blockId: string;
  kind: BlockKind;
  words: string;
  state: StepState;
  text: string;
  at: string;
  /** In dollars; 0: nothing. */
  cost: number;
  deeds: DeedView[];
}
export interface CardView {
  id: string;
  words: string;
  why: string;
  lines: ActLine[];
  state: CardState;
  text: string;
}
/** What a person can do with it right now. */
export type RunButton =
  | "go"
  | "retry"
  | "skip"
  | "pause"
  | "resume"
  | "stop"
  | "answer";

export interface ProcessRunView {
  _id: string;
  processId: string;
  name: string;
  version: number;
  state: RunState;
  /** „Nicht zugestimmt“, or what went wrong. */
  note: string;
  submitId: string | null;
  /** „Titel – Name“ */
  project: string;
  startedAt: string;
  endedAt: string | null;
  isByHand: boolean;
  /** The block it is at. */
  current: {
    words: string;
    /** What somebody has to say yes or no to. */
    question: string;
    waitsFor: WaitFor | null;
    since: string | null;
    lateAt: string | null;
    dueAt: string | null;
  } | null;
  steps: StepView[];
  cards: CardView[];
  buttons: RunButton[];
  /** In dollars. */
  cost: number;
}

const iso = (value: Date | string | null | undefined): string | null =>
  value ? new Date(value).toISOString() : null;
const dollars = (tenthsOfCents: number | undefined): number =>
  (tenthsOfCents ?? 0) / 1000;

export function buttonsOf(
  run: Pick<StoredRun, "state" | "wait" | "blocks" | "blockId">
): RunButton[] {
  const { state, wait } = run;
  if (!isLive(state)) return [];
  const block = run.blockId ? findBlock(run.blocks, run.blockId) : null;
  const asks = wait?.for === "approval";
  const skip: RunButton[] =
    block && block.kind !== "approval" && block.kind !== "end" ? ["skip"] : [];
  switch (state) {
    case "paused":
      return [
        ...(asks ? (["answer"] as const) : []),
        "resume",
        ...skip,
        "stop",
      ];
    case "stuck":
      return ["retry", ...skip, "stop"];
    case "waiting":
      return asks
        ? ["answer", "pause", "stop"]
        : [
            ...(wait?.for === "cards" ? [] : (["go"] as const)),
            ...skip,
            "pause",
            "stop",
          ];
    default:
      return ["pause", "stop"];
  }
}

const cardView = ({ id, act, why, state, text }: ProcessCard): CardView => ({
  id,
  words: actWords(act, say),
  why,
  lines: actLines(act, say),
  state,
  text,
});

const stepView = (
  step: ProcessStepInterface,
  run: StoredRun,
  names: ProcessNames
): StepView => {
  const block = findBlock(run.blocks, step.blockId);
  return {
    blockId: step.blockId,
    kind: step.kind,
    words: block ? blockWords(block, names, say) : "",
    state: step.state,
    text: step.text,
    at: new Date(step.at).toISOString(),
    cost: dollars(step.cost),
    deeds: step.deeds
      .filter(({ text }) => text)
      .map(({ key, text, why, undo, undoneAt }) => ({
        key,
        text,
        why,
        mayUndo: !!undo && !undoneAt,
        isUndone: !!undoneAt,
      })),
  };
};

async function headings(ids: readonly string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const submits = await Submit.find(
    { _id: { $in: ids } },
    SUBMIT_HEADING_FIELDS
  ).lean<
    { _id: unknown; title?: string; data?: unknown; manual?: unknown }[]
  >();
  return new Map(
    submits.map((submit) => [String(submit._id), submitHeading(submit)])
  );
}

async function viewsOf(runs: readonly StoredRun[]): Promise<ProcessRunView[]> {
  if (!runs.length) return [];
  const { processes } = await loadSetup("processes");
  const [steps, names, projects] = await Promise.all([
    ProcessStep.find({ runId: { $in: runs.map(({ _id }) => _id) } })
      .sort({ at: 1, _id: 1 })
      .lean<ProcessStepInterface[]>(),
    namesFor(
      processes,
      runs.map(({ blocks }) => blocks)
    ),
    headings(
      Array.from(
        new Set(
          runs.flatMap(({ submitId }) => (submitId ? [String(submitId)] : []))
        )
      )
    ),
  ]);
  return runs.map((run): ProcessRunView => {
    const id = String(run._id);
    const submitId = run.submitId ? String(run.submitId) : null;
    const block =
      isLive(run.state) && run.blockId
        ? findBlock(run.blocks, run.blockId)
        : null;
    return {
      _id: id,
      processId: run.processId,
      name: run.name,
      version: run.version,
      state: run.state,
      note: run.note,
      submitId,
      project: submitId ? (projects.get(submitId) ?? say("Projekt")) : "",
      startedAt: new Date(run.startedAt).toISOString(),
      endedAt: iso(run.endedAt),
      isByHand: !!run.startedBy,
      current: block && {
        words: blockWords(block, names, say),
        question: block.kind === "approval" ? block.text : "",
        waitsFor: run.wait?.for ?? null,
        since: iso(run.wait?.since),
        lateAt: iso(run.wait?.lateAt),
        dueAt: iso(run.dueAt),
      },
      steps: steps
        .filter(({ runId }) => String(runId) === id)
        .map((step) => stepView(step, run, names)),
      cards: run.cards
        .filter(({ state }) => state !== "lapsed")
        .map((card) => cardView(card)),
      buttons: buttonsOf(run),
      cost: dollars(run.cost),
    };
  });
}

const SHOWN_IN_PROJECT = 20;

/** Of one project, what is going on first. */
export async function runsOfProject(
  submitId: string
): Promise<ProcessRunView[]> {
  const runs = await ProcessRun.find({ submitId })
    .sort({ startedAt: -1, _id: -1 })
    .limit(SHOWN_IN_PROJECT)
    .lean<StoredRun[]>();
  const views = await viewsOf(runs);
  return [
    ...views.filter(({ state }) => isLive(state)),
    ...views.filter(({ state }) => !isLive(state)),
  ];
}

export const LOG_PAGE = 30;
export type LogFilter = "all" | "live" | "stuck";

/** „Protokoll“, the newest first. */
export async function listProcessRuns({
  processId,
  filter,
  before,
}: {
  processId?: string | null;
  filter: LogFilter;
  /** The start of the last one that was shown. */
  before?: Date | null;
}): Promise<{ runs: ProcessRunView[]; hasMore: boolean }> {
  const runs = await ProcessRun.find({
    ...(processId ? { processId } : {}),
    ...(filter === "live" ? { state: { $in: [...LIVE_STATES] } } : {}),
    ...(filter === "stuck" ? { state: "stuck" } : {}),
    ...(before ? { startedAt: { $lt: before } } : {}),
  })
    .sort({ startedAt: -1, _id: -1 })
    .limit(LOG_PAGE + 1)
    .lean<StoredRun[]>();
  return {
    runs: await viewsOf(runs.slice(0, LOG_PAGE)),
    hasMore: runs.length > LOG_PAGE,
  };
}

export const oneRunView = async (run: StoredRun): Promise<ProcessRunView> =>
  (await viewsOf([run]))[0];

export interface ProcessCounts {
  live: number;
  stuck: number;
  /** In the last 30 days. */
  done: number;
}

const MONTH_MS = 30 * 24 * 60 * 60_000;

/** For the list, by process. */
export async function processCounts(
  now: Date = new Date()
): Promise<Record<string, ProcessCounts>> {
  const countOf = async (where: object): Promise<Map<string, number>> =>
    new Map(
      (
        await ProcessRun.aggregate<{ _id: string; count: number }>([
          { $match: where },
          { $group: { _id: "$processId", count: { $sum: 1 } } },
        ])
      ).map(({ _id, count }) => [_id, count])
    );
  const [live, stuck, done] = await Promise.all([
    countOf({ state: { $in: [...LIVE_STATES] } }),
    countOf({ state: "stuck" }),
    countOf({
      state: "done",
      startedAt: { $gte: new Date(now.getTime() - MONTH_MS) },
    }),
  ]);
  return Object.fromEntries(
    Array.from(
      new Set([...Array.from(live.keys()), ...Array.from(done.keys())])
    ).map((id) => [
      id,
      {
        live: live.get(id) ?? 0,
        stuck: stuck.get(id) ?? 0,
        done: done.get(id) ?? 0,
      },
    ])
  );
}
