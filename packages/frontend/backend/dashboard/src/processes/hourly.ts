/**
 * „Abläufe“ without anybody at the computer: every hour what is due, and
 * right away what takes its time. Server only.
 */
import type Anthropic from "@anthropic-ai/sdk";
import { openProjectIds } from "../builder/pastEvents";
import { hourInVienna, weekdayOfDay } from "../builder/runAutomations";
import ProcessRun from "../db/models/processRun";
import { todayInVienna } from "../platform/inputs";
import { advance, type EngineOptions, startRun } from "./engine";
import { conditionsApply } from "./facts";
import { hasProject } from "./process";
import { type ProcessSettings, processSettings } from "./settings";

const AT_ONCE = 50;

/** Those with a day of their own, each once that day. */
async function startScheduled(
  settings: ProcessSettings,
  now: Date,
  until: number
): Promise<number> {
  if (hourInVienna(now) < settings.hour) return 0;
  const today = todayInVienna(now);
  let started = 0;
  for (const process of settings.processes) {
    const { trigger } = process;
    if (!process.isOn || trigger.kind !== "schedule") continue;
    if (trigger.every === "week" && weekdayOfDay(today) !== trigger.weekday) {
      continue;
    }
    const projects = hasProject(trigger) ? await openProjectIds() : [null];
    for (const submitId of projects) {
      if (Date.now() >= until) return started;
      const occasion = `day:${today}${submitId ? `:${submitId}` : ""}`;
      // Asked first: most of them had their turn an hour ago.
      if (await ProcessRun.exists({ processId: process.id, occasion })) {
        continue;
      }
      const applies = await conditionsApply(process.conditions, submitId, {
        results: {},
        event: null,
        inputs: {},
      });
      if (!applies) continue;
      const id = await startRun({ process, occasion, submitId, now }, settings);
      if (id) started += 1;
    }
  }
  return started;
}

export interface HourlyResult {
  isOn: boolean;
  started: number;
  /** Runs that were looked at. */
  worked: number;
}

/** For one company, until the time is over; the rest waits an hour. */
export async function runProcesses({
  now = () => new Date(),
  until,
  client,
  post,
}: {
  now?: () => Date;
  until: number;
  client?: Anthropic | null;
  post?: EngineOptions["post"];
}): Promise<HourlyResult> {
  const settings = await processSettings();
  const result: HourlyResult = { isOn: settings.isOn, started: 0, worked: 0 };
  if (!settings.isOn || settings.isPaused) return result;
  result.started = await startScheduled(settings, now(), until);
  const seen = new Set<string>();
  while (Date.now() < until) {
    const due = await ProcessRun.find(
      {
        state: { $in: ["queued", "running", "waiting"] },
        dueAt: { $lte: now() },
        _id: { $nin: Array.from(seen) },
      },
      "_id"
    )
      .sort({ dueAt: 1 })
      .limit(AT_ONCE)
      .lean<{ _id: unknown }[]>();
    if (!due.length) break;
    for (const { _id } of due) {
      const id = String(_id);
      seen.add(id);
      if (Date.now() >= until) break;
      await advance(id, { now, until, inBackground: true, client, post });
      result.worked += 1;
    }
  }
  return result;
}

/**
 * One run, in its own task or for an open page. Whoever handed it over may
 * still be putting it down: then again in a moment.
 */
export async function workOn(
  runId: string,
  options: Omit<EngineOptions, "inBackground"> & { until: number },
  pauseMs = 2_000
): Promise<void> {
  for (let round = 0; round < 5 && Date.now() < options.until; round++) {
    await advance(runId, { ...options, inBackground: true });
    const isLeft = await ProcessRun.exists({
      _id: runId,
      state: "waiting",
      "wait.for": "work",
    });
    if (!isLeft) return;
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
}
