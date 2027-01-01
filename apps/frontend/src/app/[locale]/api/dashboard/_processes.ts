import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { ProcessProblem } from "@com.synergy/frontend-backend-dashboard/processes/problem";
import { oneRunView } from "@com.synergy/frontend-backend-dashboard/processes/runView";
import {
  findRun,
  type StoredRun,
} from "@com.synergy/frontend-backend-dashboard/processes/runStore";
import {
  answer,
  goNow,
  pause,
  resume,
  skip,
  stop,
} from "@com.synergy/frontend-backend-dashboard/processes/control";
import { advance } from "@com.synergy/frontend-backend-dashboard/processes/engine";
import { recordChanges } from "./_audit";
import { json, requireAdmin } from "./_auth";
import { requireFeature } from "./_features";
import { NO_ORDER_RIGHT, openOrder, type OrderGate } from "./_order";
import { failed, forbidden } from "./_submitWrite";

/** „Abläufe“ of a project: for the office, customers and teams see nothing. */
export const openProcesses = (
  req: NextRequest,
  submitId: string,
  otherIds: string[] = []
) => openOrder(req, submitId, "processes", ["office"], otherIds);

export async function openProcessesToManage(
  req: NextRequest,
  submitId: string,
  otherIds: string[] = []
): Promise<OrderGate | { error: Response }> {
  const gate = await openProcesses(req, submitId, otherIds);
  if ("error" in gate || gate.mayManage) return gate;
  return { error: forbidden(NO_ORDER_RIGHT) };
}

/** Settings and „Protokoll“: admins only. */
export async function openProcessSettings(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("processes");
  return off ? { error: off } : { ctx: gate.ctx };
}

export const processFailed = (error: unknown): Response =>
  error instanceof ProcessProblem
    ? json({ success: false, error: error.message }, error.status)
    : failed(error);

/** Whoever clicked sees at once how it goes on; the rest follows. */
const WORK_MS = 8_000;

const DONE = {
  go: "Weiter",
  skip: "Übersprungen",
  pause: "Angehalten",
  resume: "Fortgesetzt",
  stop: "Abgebrochen",
  yes: "Zugestimmt",
  no: "Nicht zugestimmt",
} as const;
export type RunDeed = keyof typeof DONE;
export const isRunDeed = (value: unknown): value is RunDeed =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(DONE, value);

/** In the Änderungsprotokoll, under the project it is about. */
export const noteRunChange = (
  ctx: AccessContext,
  run: Pick<StoredRun, "_id" | "submitId" | "name">,
  after: string
): Promise<void> => {
  const submitId = run.submitId ? String(run.submitId) : null;
  return recordChanges(
    ctx,
    {
      entityType: "process",
      entityId: String(run._id),
      ...(submitId ? { submitId } : {}),
    },
    "update",
    "value",
    [{ key: "Ablauf", before: null, after }],
    run.name
  );
};

const CHANGES: Record<
  RunDeed,
  (run: StoredRun, ctx: AccessContext, now: Date) => Promise<void>
> = {
  go: (run, _ctx, now) => goNow(run, now),
  skip: (run, _ctx, now) => skip(run, now),
  pause: (run) => pause(run),
  resume: (run, _ctx, now) => resume(run, now),
  stop: (run, _ctx, now) => stop(run, now),
  yes: (run, ctx, now) => answer(run, true, ctx, now),
  no: (run, ctx, now) => answer(run, false, ctx, now),
};

/** Does it, lets the run go on and answers with how it stands then. */
export async function changeRun(
  run: StoredRun,
  deed: RunDeed,
  ctx: AccessContext
): Promise<Response> {
  await CHANGES[deed](run, ctx, new Date());
  await noteRunChange(ctx, run, DONE[deed]);
  return goOnAndShow(run);
}

export async function goOnAndShow(
  run: StoredRun,
  more: object = {}
): Promise<Response> {
  const id = String(run._id);
  await advance(id, { until: Date.now() + WORK_MS });
  const now = await findRun(id);
  return json({
    success: true,
    data: { run: now && (await oneRunView(now)), ...more },
  });
}

export const PAUSED = () => say("Alle Abläufe sind gerade angehalten.");
