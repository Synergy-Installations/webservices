/**
 * What happens in the dashboard sets off „Abläufe“ and wakes those that wait
 * for it. A receiver of platform/eventReceivers.ts. Server only.
 */
import { occasionOf } from "../builder/chain";
import ProcessRun from "../db/models/processRun";
import type { PlatformEvent } from "../platform/eventNames";
import { conditionsApply, projectState } from "./facts";
import { processSettings } from "./settings";

/** Whoever clicked waits for it; the rest follows within the hour. */
const WORK_MS = 6_000;
const MAX_WOKEN = 20;

export async function receiveProcesses(
  event: PlatformEvent,
  now: Date = new Date()
): Promise<void> {
  // Old projects from a list did not just happen (platform/viaImport.ts).
  if (!event.submitId || event.viaImport) return;
  const until = Date.now() + WORK_MS;
  const woken = await wake(event, now);
  const started = await start(event, now);
  if (!woken.length && !started.length) return;
  const { advance } = await import("./engine");
  for (const runId of [...woken, ...started]) {
    await advance(runId, { until });
  }
}

/**
 * The office has withdrawn something it had asked for. That is no event of
 * its own, but what waits for „alles Angeforderte“ may go on. It never
 * throws: the withdrawing has worked.
 */
export async function requestWithdrawn(
  submitId: string,
  now: Date = new Date()
): Promise<void> {
  try {
    const until = Date.now() + WORK_MS;
    const woken = await wake({ name: "requestAnswered", submitId }, now);
    if (!woken.length) return;
    const { advance } = await import("./engine");
    for (const runId of woken) await advance(runId, { until });
  } catch (error) {
    console.error("PROCESS_WAKE_FAILED", submitId, error);
  }
}

/** Notes it in the runs of this project, also while they are stopped. */
async function wake(
  event: Pick<PlatformEvent, "name" | "submitId">,
  now: Date
): Promise<string[]> {
  const { name, submitId } = event;
  const states = { $in: ["waiting", "paused"] as const };
  const waiting = await ProcessRun.find(
    {
      submitId,
      state: states,
      // A closed project ends the others.
      ...(name === "projectClosed" ? {} : { "wait.events": name }),
    },
    "_id wait.events"
  )
    .limit(MAX_WOKEN)
    .lean<{ _id: unknown; wait?: { events?: string[] } | null }[]>();
  for (const { _id, wait } of waiting) {
    await ProcessRun.updateOne(
      { _id, state: states, "wait.hit": null },
      {
        $set: {
          dueAt: now,
          ...(wait?.events?.includes(name) ? { "wait.hit": name } : {}),
        },
      }
    );
  }
  return waiting.map(({ _id }) => String(_id));
}

async function start(event: PlatformEvent, now: Date): Promise<string[]> {
  const settings = await processSettings();
  if (!settings.isOn || settings.isPaused) return [];
  const { submitId } = event;
  const matching = settings.processes.filter(
    ({ isOn, trigger }) =>
      isOn && trigger.kind === "event" && trigger.event === event.name
  );
  if (!matching.length) return [];
  const project = await projectState(submitId);
  // In the sample project only „Probelauf“.
  if (!project || project.isSample) return [];
  const { startRun } = await import("./engine");
  const started: string[] = [];
  for (const process of matching) {
    const applies = await conditionsApply(process.conditions, submitId, {
      results: {},
      event: null,
      inputs: {},
    });
    if (!applies) continue;
    const id = await startRun(
      {
        process,
        occasion: occasionOf(event),
        submitId,
        isAfterClosing: project.isClosed || event.name === "projectClosed",
        now,
      },
      settings
    );
    if (id) started.push(id);
  }
  return started;
}
