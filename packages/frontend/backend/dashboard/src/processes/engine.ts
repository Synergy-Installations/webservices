/**
 * Runs „Abläufe“: block by block, each one once, as far as it gets. Server
 * only. A run stands in the database before anything is done (runStore.ts),
 * so it goes on after a restart: with the next event, with the hourly run
 * (trigger/automations.ts) or with its own background task.
 *
 * What keeps it from getting out of hand: blocks have no way back (tree.ts),
 * one run per process and project, a chain of processes and rules ends
 * after the third, and there are caps for how many run and what they do a day.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { type ActionResult, done, failed } from "../builder/ruleActions";
import { chain } from "../builder/chain";
import { loadRuleProject } from "../builder/ruleFacts";
import { RULE_LIMITS } from "../builder/rules";
import ProcessRun from "../db/models/processRun";
import { noteFailure } from "../closing/noteFailure";
import type { EventName } from "../platform/eventNames";
import {
  type Block,
  blockWords,
  INPUT_PREFIX,
  pathWords,
  RESULT_PLACEHOLDER,
  type WaitUntil,
} from "./blocks";
import {
  conditionsApply,
  dayOf,
  happenedSince,
  isAllThere,
  projectState,
} from "./facts";
import { tellAboutRun } from "./notify";
import { processOrigin } from "./origin";
import type { Process } from "./process";
import {
  isRepeatable,
  isSlowAction,
  type ProcessActionContext,
  runProcessAction,
} from "./processActions";
import type { RunFacts, RunWait, WaitFor } from "./run";
import {
  actionsToday,
  claimDeed,
  closeStep,
  createRun,
  finishDeed,
  findStep,
  LostRun,
  openStep,
  releaseRun,
  runningNow,
  saveRun,
  type StoredRun,
  takeRun,
  tryStepAgain,
} from "./runStore";
import { type ProcessSettings, processSettings } from "./settings";
import {
  earliest,
  lateAt,
  MAX_TRIES,
  morningIn,
  retryAt,
  untilAt,
} from "./time";
import { aroundBlock, enterList, findBlock, nextAfter } from "./tree";
import { handOver } from "./work";

const HOUR_MS = 60 * 60_000;

export const TOO_LONG = `Nicht gestartet: Abläufe und Regeln lösen einander höchstens ${RULE_LIMITS.chain}-mal aus.`;
export const ITSELF = "Nicht gestartet: Der Ablauf hat sich selbst ausgelöst.";
const INTERRUPTED =
  "Wurde mittendrin unterbrochen. Bitte nachsehen, ob es geklappt hat.";

export const chainKey = (processId: string): string => `process:${processId}`;

/** What is behind it when something sets off this process; null: it may. */
export function heldBecause(
  processId: string,
  before: readonly string[]
): string | null {
  if (before.includes(chainKey(processId))) return ITSELF;
  return before.length >= RULE_LIMITS.chain ? TOO_LONG : null;
}

export interface EngineOptions {
  now?: () => Date;
  /** No block begins after this moment (`Date.now()`). */
  until?: number;
  /** May take its time: webhooks and the assistant run, too. */
  inBackground?: boolean;
  /** For tests. */
  client?: Anthropic | null;
  post?: ProcessActionContext["post"];
}

interface Work extends Required<Pick<EngineOptions, "until" | "inBackground">> {
  now: () => Date;
  settings: ProcessSettings;
  options: EngineOptions;
}

// --- Going on ------------------------------------------------------------

/**
 * Takes a run as far as it gets right now. Does nothing if somebody else is
 * at it, if it is stopped, or while everything is paused.
 */
export async function advance(
  runId: string,
  options: EngineOptions = {}
): Promise<void> {
  const settings = await processSettings();
  if (!settings.isOn || settings.isPaused) return;
  const work: Work = {
    now: options.now ?? (() => new Date()),
    until: options.until ?? Infinity,
    inBackground: !!options.inBackground,
    settings,
    options,
  };
  // What it waits for may happen while it is being put down.
  for (let round = 0; round < 3; round++) {
    const run = await takeRun(runId, work.now());
    if (!run) return;
    await hold(run, work);
    const wasWoken = await ProcessRun.exists({
      _id: runId,
      state: "waiting",
      "wait.hit": { $ne: null },
    });
    if (!wasWoken || Date.now() >= work.until) return;
  }
}

async function hold(run: StoredRun, work: Work): Promise<void> {
  try {
    await chain.run([...run.chain, chainKey(run.processId)], () =>
      go(run, work)
    );
  } catch (error) {
    if (error instanceof LostRun) return;
    console.error("PROCESS_FAILED", String(run._id), error);
    await noteFailure(
      "event",
      error,
      run.submitId ? String(run.submitId) : null
    );
    await stuck(run, "Das hat nicht geklappt.", work).catch(() => {});
  } finally {
    await releaseRun(run);
  }
}

const submitOf = (run: StoredRun): string | null =>
  run.submitId ? String(run.submitId) : null;

async function go(start: StoredRun, work: Work): Promise<void> {
  let run: StoredRun | null = start;
  while (run) {
    const current: StoredRun = run;
    const over = await endsBecause(current, work);
    if (over) {
      await finish(current, "ended", over, work);
      return;
    }
    if (current.state === "queued") {
      if ((await runningNow()) >= work.settings.running) {
        const later = new Date(work.now().getTime() + HOUR_MS);
        await saveRun(current, { dueAt: later }, work.now());
        return;
      }
      run = await saveRun(current, { state: "running" }, work.now());
      continue;
    }
    if (current.wait) {
      run = await afterWait(current, current.wait, work);
      continue;
    }
    const block = current.blockId
      ? findBlock(current.blocks, current.blockId)
      : null;
    if (!block) {
      await finish(current, "done", "", work);
      return;
    }
    if (Date.now() >= work.until) {
      await saveRun(current, { dueAt: work.now() }, work.now());
      return;
    }
    run = await enter(current, block, work);
  }
}

async function endsBecause(
  run: StoredRun,
  { settings }: Work
): Promise<string | null> {
  // Changed, it goes on as it was; deleted, nobody wants it any more.
  if (!settings.processes.some(({ id }) => id === run.processId)) {
    return "Den Ablauf gibt es nicht mehr.";
  }
  const submitId = submitOf(run);
  if (!submitId) return null;
  const project = await projectState(submitId);
  if (!project) return "Das Projekt gibt es nicht mehr.";
  const waitsForIt = run.wait?.events.includes("projectClosed");
  return project.isClosed && !run.isAfterClosing && !waitsForIt
    ? "Das Projekt ist abgeschlossen."
    : null;
}

async function finish(
  run: StoredRun,
  state: "done" | "ended",
  note: string,
  { now }: Work
): Promise<null> {
  await saveRun(run, { state, note, blockId: null }, now());
  return null;
}

/** Stands still until somebody looks. They are told once. */
async function stuck(run: StoredRun, text: string, { now }: Work) {
  await saveRun(
    run,
    { state: "stuck", note: text, wait: null, dueAt: null },
    now()
  );
  await tellAboutRun(run, `Ablauf „${run.name}“ kommt nicht weiter: ${text}`);
  return null;
}

/** To this block; null: that was the last one. */
async function goTo(
  run: StoredRun,
  from: string,
  next: string | null,
  work: Work,
  facts: RunFacts = run.facts,
  change: { isAfterClosing?: boolean } = {}
): Promise<StoredRun | null> {
  if (next) {
    return saveRun(
      run,
      {
        state: "running",
        blockId: next,
        wait: null,
        dueAt: work.now(),
        facts,
        ...change,
      },
      work.now()
    );
  }
  const saved = await saveRun(run, { facts }, work.now());
  // Behind a „Nein“ nothing follows, whatever was done there.
  const isRefused =
    findBlock(run.blocks, from)?.kind === "approval" ||
    !!aroundBlock(run.blocks, from)?.some(({ key }) => key === "no");
  return finish(
    saved,
    isRefused ? "ended" : "done",
    isRefused ? "Dem wurde nicht zugestimmt." : "",
    work
  );
}

const goOn = (
  run: StoredRun,
  block: Block,
  work: Work,
  facts?: RunFacts,
  change?: { isAfterClosing?: boolean }
) => {
  const next = nextAfter(run.blocks, block.id);
  if (next || block.kind !== "approval") {
    return goTo(run, block.id, next, work, facts, change);
  }
  // „Ja“ at the very end.
  return finish(run, "done", "", work);
};

// --- Waiting -------------------------------------------------------------

const newWait = (
  waitsFor: WaitFor,
  since: Date,
  more: Partial<Pick<RunWait, "events" | "lateAt">> = {}
): RunWait => ({
  for: waitsFor,
  events: [],
  since,
  lateAt: null,
  hit: null,
  byUserId: null,
  ...more,
});

const waitUntil = (
  run: StoredRun,
  waitsFor: WaitFor,
  dueAt: Date | null,
  work: Work,
  more?: Partial<Pick<RunWait, "events" | "lateAt">>
) =>
  saveRun(
    run,
    {
      state: "waiting",
      wait: newWait(waitsFor, work.now(), more),
      dueAt,
    },
    work.now()
  );

const WAKES: Record<WaitUntil["kind"], readonly EventName[]> = {
  event: [],
  requests: [
    "requestsComplete",
    "requestAnswered",
    "requestAccepted",
    "requestCreated",
  ],
  duration: [],
  // The day may come, or another one.
  date: ["bookingCreated", "bookingMoved", "bookingCancelled"],
};

/** What to do with a run that waits; null: it still does. */
async function afterWait(
  run: StoredRun,
  wait: RunWait,
  work: Work
): Promise<StoredRun | null> {
  const now = work.now();
  const isDue = !!run.dueAt && new Date(run.dueAt) <= now;
  const isLate = !!wait.lateAt && new Date(wait.lateAt) <= now;
  const block = run.blockId ? findBlock(run.blocks, run.blockId) : null;
  if (!block) return finish(run, "done", "", work);
  const again = () =>
    saveRun(run, { state: "running", wait: null, dueAt: now }, now);

  switch (wait.for) {
    case "retry":
    case "room":
      return isDue || wait.hit ? again() : null;
    case "work":
      return work.inBackground ? again() : null;
    case "approval": {
      if (wait.hit === "yes") {
        await closeStep(run, block.id, "done", "Zugestimmt.", now);
        // What happened meanwhile counts: the offer was sent before „Ja“.
        return goOn(run, block, work);
      }
      if (!wait.hit && !isLate) return null;
      await closeStep(
        run,
        block.id,
        "done",
        wait.hit ? "Nicht zugestimmt." : "Niemand hat rechtzeitig geantwortet.",
        now
      );
      return goTo(run, block.id, enterList(run.blocks, block, "no"), work);
    }
    case "cards": {
      const isOpen = run.cards.some(
        ({ blockId, state }) =>
          blockId === block.id && (state === "open" || state === "doing")
      );
      if (isOpen && !isLate) return null;
      if (isOpen) await lapseCards(run, block.id, now);
      return goOn(run, block, work, { ...run.facts, since: now });
    }
    default:
      return afterUntil(run, block, wait, isLate, work);
  }
}

const lapseCards = (run: StoredRun, blockId: string, now: Date) =>
  ProcessRun.updateOne(
    { _id: run._id },
    {
      $set: { "cards.$[card].state": "lapsed", "cards.$[card].decidedAt": now },
    },
    {
      arrayFilters: [
        { "card.blockId": blockId, "card.state": { $in: ["open", "doing"] } },
      ],
    }
  );

async function afterUntil(
  run: StoredRun,
  block: Block,
  wait: RunWait,
  isLate: boolean,
  work: Work
): Promise<StoredRun | null> {
  if (block.kind !== "wait") return goOn(run, block, work);
  const now = work.now();
  const { until, late } = block;
  const submitId = submitOf(run);
  const { hour } = work.settings;
  const isByHand = wait.hit === "go";

  let event: EventName | null = null;
  let isOver = isByHand;
  let target: Date | null = null;
  if (until.kind === "event") {
    event = until.events.includes(wait.hit as EventName)
      ? (wait.hit as EventName)
      : submitId
        ? await happenedSince(
            until.events,
            submitId,
            new Date(run.facts.since),
            now
          )
        : null;
    isOver ||= !!event;
  } else if (until.kind === "requests") {
    isOver ||= !submitId || (await isAllThere(submitId));
  } else {
    target = untilAt(
      until,
      new Date(wait.since),
      hour,
      await dayOf(until, submitId)
    );
    isOver ||= !!target && target <= now;
  }

  const facts: RunFacts = { ...run.facts, event, since: now };
  if (isOver) {
    await closeStep(
      run,
      block.id,
      "done",
      isByHand ? "Von Hand weiter." : "Ist da.",
      now
    );
    // After the closing it goes on, if that is what it waited for.
    return goOn(
      run,
      block,
      work,
      facts,
      event === "projectClosed" ? { isAfterClosing: true } : {}
    );
  }
  if (isLate && late) {
    await closeStep(run, block.id, "done", "Nichts gekommen.", now);
    return goTo(
      run,
      block.id,
      enterList(run.blocks, block, "late"),
      work,
      facts
    );
  }
  // What was lost on the way is found the next morning.
  const look =
    until.kind === "duration" || (until.kind === "date" && until.of === "day")
      ? null
      : morningIn(1, now, hour);
  const saved = await saveRun(
    run,
    {
      dueAt: earliest(target, wait.lateAt ? new Date(wait.lateAt) : null, look),
      // Something happened that was not it.
      ...(wait.hit ? { wait: { ...wait, hit: null } } : {}),
    },
    now
  );
  // It came while this was looking.
  return saved.wait?.hit ? saved : null;
}

// --- Blocks --------------------------------------------------------------

async function enter(
  run: StoredRun,
  block: Block,
  work: Work
): Promise<StoredRun | null> {
  const now = work.now();
  const { hour } = work.settings;
  switch (block.kind) {
    case "end":
      await openStep(run, block, now);
      await closeStep(run, block.id, "done", block.note || "Ende.", now);
      return finish(run, "done", block.note, work);
    case "branch": {
      await openStep(run, block, now);
      for (const path of block.paths) {
        if (await conditionsApply(path.conditions, submitOf(run), run.facts)) {
          const text = `Weg: ${pathWords(path)}`;
          await closeStep(run, block.id, "done", text, now);
          return goTo(
            run,
            block.id,
            enterList(run.blocks, block, `path:${path.id}`),
            work
          );
        }
      }
      await closeStep(run, block.id, "done", "Weg: Sonst", now);
      return goTo(run, block.id, enterList(run.blocks, block, "else"), work);
    }
    case "wait":
      await openStep(run, block, now);
      return waitUntil(
        run,
        block.until.kind === "date" ? "date" : block.until.kind,
        now,
        work,
        {
          events: [
            ...(block.until.kind === "event"
              ? block.until.events
              : WAKES[block.until.kind]),
          ],
          lateAt: lateAt(block.late, now, hour),
        }
      );
    case "approval": {
      const { isNew } = await openStep(run, block, now);
      const lastDay = morningIn(block.days, now, hour);
      const waiting = await waitUntil(run, "approval", lastDay, work, {
        lateAt: lastDay,
      });
      if (isNew) {
        await tellAboutRun(
          run,
          `Bitte zustimmen: ${block.text}`,
          block.to === "person" ? block.personId : ""
        );
      }
      // Somebody may have been very quick.
      return waiting.wait?.hit ? waiting : null;
    }
    case "action":
      return act(run, block, work);
    case "assistant":
      return ask(run, block, work);
  }
}

/** For texts that stay in the office. */
const innerValues = ({ facts }: StoredRun): Record<string, string> => ({
  ...Object.fromEntries(
    Object.entries(facts.inputs).map(([key, value]) => [
      INPUT_PREFIX + key,
      value,
    ])
  ),
  [RESULT_PLACEHOLDER]: facts.text,
});

/**
 * Notes that this block is being done. "skip": it was done before; a text:
 * somebody has to look first.
 */
async function claim(
  run: StoredRun,
  block: Block,
  isSafeAgain: boolean,
  { now }: Work
): Promise<{ tries: number } | "skip" | string> {
  const { step, isNew } = await openStep(run, block, now());
  if (isNew) return { tries: 1 };
  if (step.state === "done" || step.state === "skipped") return "skip";
  if (step.state === "running") {
    // The program stopped in the middle.
    if (!isSafeAgain) return INTERRUPTED;
    if (step.tries >= MAX_TRIES) return "Es hat mehrmals nicht geklappt.";
  }
  await tryStepAgain(run, block.id, now());
  return { tries: step.tries + 1 };
}

/** Waits until tomorrow if the cap for today is reached. */
async function needsRoom(
  run: StoredRun,
  block: Block,
  work: Work
): Promise<boolean> {
  const { perDay, hour } = work.settings;
  if (await findStep(run, block.id)) return false;
  if ((await actionsToday(work.now())) < perDay) return false;
  await waitUntil(run, "room", morningIn(1, work.now(), hour), work);
  return true;
}

/** It did not work: later again, or somebody has to look. */
async function afterFailure(
  run: StoredRun,
  block: Block,
  result: ActionResult,
  tries: number,
  work: Work
): Promise<null> {
  const now = work.now();
  await closeStep(run, block.id, "failed", result.text, now);
  const next = result.mayRetry ? retryAt(tries, now) : null;
  if (!next) return stuck(run, result.text, work);
  await waitUntil(run, "retry", next, work);
  return null;
}

async function act(
  run: StoredRun,
  block: Extract<Block, { kind: "action" }>,
  work: Work
): Promise<StoredRun | null> {
  const { action } = block;
  if (isSlowAction(action) && !work.inBackground) {
    return leaveForBackground(run, work);
  }
  if (await needsRoom(run, block, work)) return null;
  const claimed = await claim(run, block, isRepeatable(action), work);
  if (claimed === "skip") return goOn(run, block, work);
  if (typeof claimed === "string") return stuck(run, claimed, work);

  const submitId = submitOf(run);
  const runId = String(run._id);
  const process = { id: run.processId, name: run.name };
  const result = await runProcessAction(action, {
    runId,
    blockId: block.id,
    process,
    submitId,
    now: work.now(),
    origin: processOrigin(
      { runId, processId: process.id, ...process },
      block.id
    ),
    project: submitId ? await loadRuleProject(submitId, []) : null,
    values: innerValues(run),
    start: (processId) => startAnother(run, block.id, processId, work),
    ...(work.options.post ? { post: work.options.post } : {}),
  });
  if (!result.ok) return afterFailure(run, block, result, claimed.tries, work);
  const now = work.now();
  if (result.undo) {
    const deed = { key: "action", text: result.text, why: "" };
    await claimDeed(run, block.id, deed, now);
    await finishDeed(run, block.id, deed.key, { undo: result.undo });
  }
  await closeStep(run, block.id, "done", result.text, now);
  // Its own step is not what a later „Warten“ waits for.
  const isOwnEvent = action.kind === "nextStep" || action.kind === "setStep";
  return goOn(
    run,
    block,
    work,
    isOwnEvent
      ? { ...run.facts, since: new Date(now.getTime() + 1) }
      : run.facts
  );
}

/** Not while somebody waits for an answer: the background task does it. */
async function leaveForBackground(run: StoredRun, work: Work): Promise<null> {
  await waitUntil(run, "work", work.now(), work);
  await handOver(String(run._id));
  return null;
}

async function ask(
  run: StoredRun,
  block: Extract<Block, { kind: "assistant" }>,
  work: Work
): Promise<StoredRun | null> {
  const { settings } = work;
  if (!settings.hasAssistant) {
    return stuck(run, "Der Assistent in Abläufen ist ausgeschaltet.", work);
  }
  if (!work.inBackground) return leaveForBackground(run, work);
  if (await needsRoom(run, block, work)) return null;
  // What it did is noted one by one, so it can begin again.
  const claimed = await claim(run, block, true, work);
  if (claimed === "skip") return goOn(run, block, work);
  if (typeof claimed === "string") return stuck(run, claimed, work);

  // Only who needs it loads it: this file is read with every event.
  const { runAssistantBlock } = await import("./assistantBlock");
  const answer = await runAssistantBlock(run, block, {
    settings,
    now: work.now,
    until: work.until,
    client: work.options.client,
  });
  const now = work.now();
  if (answer.kind === "failed") {
    const { text, mayRetry } = answer;
    const result = { ok: false, text, ...(mayRetry ? { mayRetry } : {}) };
    return afterFailure(run, block, result, claimed.tries, work);
  }
  await closeStep(run, block.id, "done", answer.why || answer.result, now);
  const facts: RunFacts = {
    ...run.facts,
    results: { ...run.facts.results, [block.id]: answer.result },
    text: block.result === "text" ? answer.result : run.facts.text,
    since: now,
  };
  if (!answer.cards) return goOn(run, block, work, facts);
  const lastDay = morningIn(block.days, now, settings.hour);
  const waiting = await saveRun(
    run,
    {
      state: "waiting",
      wait: newWait("cards", now, { lateAt: lastDay }),
      dueAt: lastDay,
      facts,
    },
    now
  );
  await tellAboutRun(
    run,
    answer.cards === 1
      ? `Der Assistent schlägt etwas vor und braucht Ihre Entscheidung: ${run.name}`
      : `Der Assistent schlägt ${answer.cards} Sachen vor und braucht Ihre Entscheidung: ${run.name}`
  );
  // Decided already, while it was still working.
  return waiting;
}

// --- Starting ------------------------------------------------------------

export interface StartInput {
  process: Process;
  occasion: string;
  submitId: string | null;
  startedBy?: string | null;
  inputs?: Record<string, string>;
  /** It is about a project that was closed already. */
  isAfterClosing?: boolean;
  now: Date;
}

/**
 * Writes down a new run; `advance` takes it from there. Null: it had this
 * occasion before, or is going on in this project.
 */
export async function startRun(
  input: StartInput,
  { running }: Pick<ProcessSettings, "running">
): Promise<string | null> {
  const before = chain.getStore() ?? [];
  const held = heldBecause(input.process.id, before) ?? undefined;
  const id = await createRun({
    ...input,
    chain: before,
    held,
    isQueued: !held && (await runningNow()) >= running,
  });
  return held ? null : id;
}

async function startAnother(
  run: StoredRun,
  blockId: string,
  processId: string,
  work: Work
): Promise<ActionResult> {
  const process = work.settings.processes.find(({ id }) => id === processId);
  if (!process) return failed("Diesen Ablauf gibt es nicht mehr.");
  if (!process.isOn) return failed(`„${process.name}“ ist ausgeschaltet.`);
  const why = heldBecause(processId, chain.getStore() ?? []);
  if (why) return failed(why);
  const submitId = submitOf(run);
  if (
    !(await conditionsApply(process.conditions, submitId, {
      results: {},
      event: null,
      inputs: {},
    }))
  ) {
    return done(`„${process.name}“ passt nicht zu diesem Projekt.`);
  }
  const id = await startRun(
    {
      process,
      occasion: `run:${String(run._id)}:${blockId}`,
      submitId,
      isAfterClosing: run.isAfterClosing,
      now: work.now(),
    },
    work.settings
  );
  if (!id) return done(`„${process.name}“ läuft schon.`);
  await advance(id, work.options);
  return done(`„${process.name}“ gestartet.`);
}

/** For the list: „Warten, bis alles Angeforderte da ist“ */
export const currentWords = (
  run: Pick<StoredRun, "blocks" | "blockId">
): string => {
  const block = run.blockId ? findBlock(run.blocks, run.blockId) : null;
  return block ? blockWords(block) : "";
};
