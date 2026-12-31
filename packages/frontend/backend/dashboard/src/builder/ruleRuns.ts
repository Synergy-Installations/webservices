/** What the rules did: once per occasion, and the list on the page. Server only. */
import AutomationRun, {
  type AutomationRunInterface,
} from "../db/models/automationRun";
import Submit from "../db/models/submit";
import { SUBMIT_HEADING_FIELDS, submitHeading } from "../auth/invitations";
import type { ActionResult } from "./ruleActions";
import { say } from "../language/serverLanguage";

const HOUR_MS = 60 * 60 * 1000;
/** Longer than any run may take: it was cut off. */
const LOST_MS = 10 * 60 * 1000;

const isDuplicate = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 11000;

/** Null: this rule had this occasion before. */
export async function claimRun(input: {
  ruleId: string;
  occasion: string;
  submitId: string | null;
  now: Date;
  /** Why it does not run although it applies. */
  held?: string;
}): Promise<string | null> {
  const { ruleId, occasion, submitId, now, held } = input;
  try {
    const doc = await AutomationRun.create({
      ruleId,
      occasion,
      submitId,
      at: now,
      state: held ? "held" : "running",
      note: held ?? "",
      results: [],
    });
    return String(doc._id);
  } catch (error) {
    if (isDuplicate(error)) return null;
    throw error;
  }
}

export const finishRun = (
  runId: string,
  results: readonly ActionResult[]
): Promise<unknown> =>
  AutomationRun.updateOne(
    { _id: runId },
    {
      $set: {
        state: results.every(({ ok }) => ok) ? "done" : "failed",
        results,
      },
    }
  );

/** How many rules ran in the last hour, for the cap of the company. */
export const runsLastHour = (now: Date): Promise<number> =>
  AutomationRun.countDocuments({
    at: { $gt: new Date(now.getTime() - HOUR_MS) },
    state: { $ne: "held" },
  });

export interface RunView {
  _id: string;
  ruleId: string;
  at: string;
  state: AutomationRunInterface["state"];
  note: string;
  results: { ok: boolean; text: string }[];
  submitId: string | null;
  /** „Titel – Name“; "" if it was not about one project. */
  project: string;
}

/** Newest first. */
export async function listRuns(
  ruleId: string | null,
  now: Date = new Date(),
  limit = 50
): Promise<RunView[]> {
  const runs = await AutomationRun.find(ruleId ? { ruleId } : {})
    .sort({ at: -1, _id: -1 })
    .limit(limit)
    .lean<AutomationRunInterface[]>();
  const ids = Array.from(
    new Set(
      runs.flatMap(({ submitId }) => (submitId ? [String(submitId)] : []))
    )
  );
  const submits = ids.length
    ? await Submit.find({ _id: { $in: ids } }, SUBMIT_HEADING_FIELDS).lean<
        { _id: unknown; title?: string; data?: unknown; manual?: unknown }[]
      >()
    : [];
  const names = new Map(
    submits.map((submit) => [String(submit._id), submitHeading(submit)])
  );
  return runs.map((run) => {
    const submitId = run.submitId ? String(run.submitId) : null;
    const isLost =
      run.state === "running" &&
      now.getTime() - new Date(run.at).getTime() > LOST_MS;
    return {
      _id: String(run._id),
      ruleId: run.ruleId,
      at: new Date(run.at).toISOString(),
      state: isLost ? "failed" : run.state,
      note: isLost ? "Wurde unterbrochen." : (run.note ?? ""),
      results: (run.results ?? []).map(({ ok, text }) => ({ ok, text })),
      submitId,
      project: submitId ? (names.get(submitId) ?? say("Projekt")) : "",
    };
  });
}
