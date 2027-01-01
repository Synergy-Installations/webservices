/**
 * What people do with a run: on, over a block, stop, yes or no, and the cards
 * of the assistant. Every change asks for the state it is made from, so two
 * clicks count once. `advance` takes it from there. Server only.
 */
import type { AccessContext } from "../auth/access";
import { loadRuleProject } from "../builder/ruleFacts";
import ProcessRun from "../db/models/processRun";
import ProcessStep from "../db/models/processStep";
import { actWords, editedAct } from "./acts";
import type { Block } from "./blocks";
import { startRun } from "./engine";
import { conditionsApply, projectState } from "./facts";
import { processOrigin, stableId } from "./origin";
import { performAct } from "./performAct";
import { ProcessProblem } from "./problem";
import { hasProject, type Process } from "./process";
import { LIVE_STATES, type RunState } from "./run";
import {
  claimDeed,
  closeStep,
  finishDeed,
  findRun,
  openStep,
  type StoredRun,
} from "./runStore";
import { processSettings } from "./settings";
import { enterList, findBlock, nextAfter } from "./tree";

const CHANGED =
  "Das hat sich gerade geändert. Bitte die Seite neu laden und noch einmal ansehen.";

/** A run of this project; null as `submitId`: one about the company. */
export async function openRun(
  runId: string,
  submitId: string | null
): Promise<StoredRun> {
  const run = await findRun(runId);
  const isHere =
    run && (run.submitId ? String(run.submitId) : null) === submitId;
  if (!isHere) throw new ProcessProblem("Diesen Ablauf gibt es nicht.", 404);
  return run;
}

const blockOf = (run: StoredRun): Block | null =>
  run.blockId ? findBlock(run.blocks, run.blockId) : null;

async function change(
  run: StoredRun,
  from: readonly RunState[],
  set: Record<string, unknown>,
  /** Something else about it that has to be the same. */
  where: Record<string, unknown> = {},
  unset?: Record<string, 1>
): Promise<void> {
  const { matchedCount } = await ProcessRun.updateOne(
    { _id: run._id, state: { $in: [...from] }, blockId: run.blockId, ...where },
    { $set: set, ...(unset ? { $unset: unset } : {}) }
  );
  if (!matchedCount) throw new ProcessProblem(CHANGED);
}

/** Whoever is at it right now finds out with the next block. */
const LET_GO = { lease: "", busyUntil: null };

export const pause = (run: StoredRun): Promise<void> =>
  change(run, ["queued", "running", "waiting"], {
    state: "paused",
    ...LET_GO,
  });

export const resume = (run: StoredRun, now: Date): Promise<void> =>
  change(run, ["paused"], {
    state: run.wait ? "waiting" : "running",
    dueAt: now,
    ...LET_GO,
  });

export const stop = (run: StoredRun, now: Date): Promise<void> =>
  change(
    run,
    LIVE_STATES,
    {
      state: "stopped",
      endedAt: now,
      dueAt: null,
      wait: null,
      note: "",
      ...LET_GO,
    },
    {},
    { liveKey: 1 }
  );

/** „Weiter“: does not wait any longer, or tries again. */
export async function goNow(run: StoredRun, now: Date): Promise<void> {
  const block = blockOf(run);
  if (run.state === "stuck" && block) {
    // As if it had not been tried; also what was cut off in the middle.
    await ProcessStep.updateOne(
      { runId: run._id, blockId: block.id, state: { $ne: "done" } },
      { $set: { state: "failed", tries: 0 } }
    );
    await change(run, ["stuck"], {
      state: "running",
      wait: null,
      note: "",
      dueAt: now,
      ...LET_GO,
    });
    return;
  }
  const waitsFor = run.wait?.for;
  if (run.state !== "waiting" || !waitsFor) throw new ProcessProblem(CHANGED);
  if (waitsFor === "approval" || waitsFor === "cards") {
    throw new ProcessProblem("Hier braucht es Ihre Entscheidung.", 400);
  }
  await change(
    run,
    ["waiting"],
    { "wait.hit": "go", dueAt: now },
    { "wait.for": waitsFor }
  );
}

/** „Überspringen“: as if this block was not there. */
export async function skip(run: StoredRun, now: Date): Promise<void> {
  const block = blockOf(run);
  if (!block) throw new ProcessProblem(CHANGED);
  if (block.kind === "approval") {
    throw new ProcessProblem(
      "Eine Zustimmung lässt sich nicht überspringen. Bitte mit Ja oder Nein antworten.",
      400
    );
  }
  const next =
    block.kind === "branch"
      ? enterList(run.blocks, block, "else")
      : nextAfter(run.blocks, block.id);
  await change(run, ["waiting", "stuck", "paused"], {
    state: "running",
    blockId: next,
    wait: null,
    note: "",
    dueAt: now,
    ...LET_GO,
  });
  await ProcessRun.updateOne(
    { _id: run._id },
    { $set: { "cards.$[card].state": "lapsed" } },
    { arrayFilters: [{ "card.blockId": block.id, "card.state": "open" }] }
  );
  await openStep(run, block, now);
  await closeStep(run, block.id, "skipped", "Von Hand übersprungen.", now);
}

type Person = Pick<AccessContext, "dbUserId" | "userId" | "isAdmin">;

/** „Ja“ or „Nein“ to an approval. */
export async function answer(
  run: StoredRun,
  isYes: boolean,
  person: Person,
  now: Date
): Promise<void> {
  const block = blockOf(run);
  if (block?.kind !== "approval" || run.wait?.for !== "approval") {
    throw new ProcessProblem(CHANGED);
  }
  if (
    block.to === "person" &&
    block.personId !== person.dbUserId &&
    !person.isAdmin
  ) {
    throw new ProcessProblem("Das entscheidet jemand anderer.", 403);
  }
  await change(
    run,
    ["waiting", "paused"],
    {
      "wait.hit": isYes ? "yes" : "no",
      "wait.byUserId": person.dbUserId,
      dueAt: now,
    },
    { "wait.for": "approval", "wait.hit": null }
  );
}

/** What the person has to be allowed to do for this card. */
export const cardNeeds = (
  run: StoredRun,
  cardId: string
): "offers" | "project" =>
  run.cards.find(({ id }) => id === cardId)?.act.kind === "offerDraft"
    ? "offers"
    : "project";

/**
 * A card of the assistant: the office does it, in its own name, or not. The
 * words can be changed before; whom it reaches cannot.
 */
export async function decideCard(
  run: StoredRun,
  cardId: string,
  isYes: boolean,
  body: unknown,
  person: Person,
  now: Date
): Promise<{ text: string; ok: boolean }> {
  const card = run.cards.find(({ id }) => id === cardId);
  const submitId = run.submitId ? String(run.submitId) : null;
  if (!card || !submitId) {
    throw new ProcessProblem("Diesen Vorschlag gibt es nicht mehr.", 404);
  }
  const edited = editedAct(card.act, body);
  if ("error" in edited) throw new ProcessProblem(edited.error, 400);
  const { matchedCount } = await ProcessRun.updateOne(
    {
      _id: run._id,
      state: { $in: [...LIVE_STATES] },
      cards: { $elemMatch: { id: cardId, state: "open" } },
    },
    {
      $set: {
        "cards.$.state": isYes ? "doing" : "refused",
        "cards.$.act": edited.act,
        "cards.$.byUserId": person.dbUserId,
        "cards.$.decidedAt": now,
      },
    }
  );
  if (!matchedCount) throw new ProcessProblem(CHANGED);

  let result = { ok: true, text: "" };
  if (isYes) {
    const origin = processOrigin(
      { runId: String(run._id), processId: run.processId, name: run.name },
      card.blockId,
      { userId: person.userId, dbUserId: person.dbUserId }
    );
    const done = await performAct(edited.act, {
      origin,
      project: await loadRuleProject(submitId, []),
      id: stableId(String(run._id), card.blockId, cardId),
      isAlone: false,
    });
    result = { ok: done.ok, text: done.text };
    await ProcessRun.updateOne(
      { _id: run._id, cards: { $elemMatch: { id: cardId } } },
      {
        $set: {
          "cards.$.state": done.ok ? "done" : "failed",
          "cards.$.text": done.text,
        },
      }
    );
    if (done.ok) {
      const key = `card:${cardId}`;
      const text = actWords(edited.act);
      await claimDeed(run, card.blockId, { key, text, why: card.why }, now);
      await finishDeed(run, card.blockId, key, { undo: done.undo ?? null });
    }
  }
  // Looks whether that was the last one.
  await ProcessRun.updateOne(
    { _id: run._id, state: "waiting", "wait.for": "cards" },
    { $set: { dueAt: now } }
  );
  return result;
}

// --- By hand -------------------------------------------------------------

/** Processes somebody can start in this project right now. */
export async function startable(submitId: string): Promise<Process[]> {
  const settings = await processSettings();
  if (!settings.isOn || settings.isPaused) return [];
  const live = await ProcessRun.find(
    { submitId, state: { $in: [...LIVE_STATES] } },
    "processId"
  ).lean<{ processId: string }[]>();
  const found: Process[] = [];
  for (const process of settings.processes) {
    if (!process.isOn || !hasProject(process.trigger)) continue;
    if (live.some(({ processId }) => processId === process.id)) continue;
    const applies = await conditionsApply(process.conditions, submitId, {
      results: {},
      event: null,
      inputs: {},
    });
    if (applies) found.push(process);
  }
  return found;
}

export async function startByHand(
  processId: string,
  submitId: string,
  byUserId: string,
  now: Date
): Promise<string> {
  const settings = await processSettings();
  const process = settings.processes.find(({ id }) => id === processId);
  if (!process?.isOn || !hasProject(process.trigger)) {
    throw new ProcessProblem("Dieser Ablauf ist ausgeschaltet.");
  }
  if (settings.isPaused) {
    throw new ProcessProblem("Alle Abläufe sind gerade angehalten.");
  }
  const project = await projectState(submitId);
  if (!project) throw new ProcessProblem("Das Projekt gibt es nicht.", 404);
  if (project.isSample) {
    throw new ProcessProblem(
      "Im Beispielprojekt geht nur der Probelauf in den Einstellungen.",
      400
    );
  }
  // Two clicks count the same runs before them, so the second one is none.
  const before = await ProcessRun.countDocuments({ processId, submitId });
  const id = await startRun(
    {
      process,
      occasion: `manual:${submitId}:${before}`,
      submitId,
      startedBy: byUserId,
      isAfterClosing: project.isClosed,
      now,
    },
    settings
  );
  if (!id) throw new ProcessProblem("Dieser Ablauf läuft hier schon.");
  return id;
}

/** Ends everything of one process that is going on. */
export async function stopAll(processId: string, now: Date): Promise<number> {
  const { modifiedCount } = await ProcessRun.updateMany(
    { processId, state: { $in: [...LIVE_STATES] } },
    {
      $set: {
        state: "stopped",
        endedAt: now,
        dueAt: null,
        wait: null,
        ...LET_GO,
      },
      $unset: { liveKey: 1 },
    }
  );
  return modifiedCount;
}
