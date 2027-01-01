/**
 * What a block „Etwas tun“ does. Server only. The actions of „Regeln“ are
 * the same ones (builder/ruleActions.ts); like there, nothing here releases,
 * deletes or changes rights, and nothing may be added that does.
 */
import {
  type ActionContext,
  type ActionResult,
  done,
  failed,
  NO_PROJECT,
  runAction,
} from "../builder/ruleActions";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import { setWithAudit } from "../platform/auditStore";
import { emitEvent } from "../platform/events";
import { freeDaysFor } from "../scheduling/daysForProject";
import {
  type ProjectOfServices,
  SERVICE_FIELDS,
} from "../services/serviceStore";
import {
  type ExtraAction,
  isExtraAction,
  type ProcessAction,
  type ProcessActionKind,
} from "./blocks";
import {
  makeOfferDraft,
  makeTask,
  requestMissing,
  requestThis,
} from "./officeTasks";
import { stableId } from "./origin";
import { sendWebhook } from "./webhookOut";

export interface ProcessActionContext extends ActionContext {
  runId: string;
  blockId: string;
  process: { id: string; name: string };
  submitId: string | null;
  now: Date;
  /** Starts another process for the same project (engine.ts). */
  start: (processId: string) => Promise<ActionResult>;
  /** Instead of the network, for tests. */
  post?: (
    url: string,
    body: string,
    headers: Record<string, string>
  ) => Promise<number>;
}

/** Goes out of the house and takes its time: never while somebody waits. */
export const isSlowAction = ({ kind }: ProcessAction): boolean =>
  kind === "webhook";

/**
 * Done twice, these do it once. The others have no memory: if the program
 * stopped in the middle, a person has to look whether it went out.
 */
const REPEATABLE: readonly ProcessActionKind[] = [
  "task",
  "addPerson",
  "setField",
  "template",
  "request",
  "requestMissing",
  "askDay",
  "offerDraft",
  "taskFor",
  "setStep",
  "startProcess",
  // The other program sees by the id that it had this before.
  "webhook",
];
export const isRepeatable = ({ kind }: ProcessAction): boolean =>
  REPEATABLE.includes(kind);

const sameTitle = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

async function setStep(
  title: string,
  { project, origin }: ProcessActionContext
): Promise<ActionResult> {
  if (!project) return NO_PROJECT;
  const { submitId, currentStepId } = project;
  const steps = await Step.find({ submitId }, "title order")
    .sort({ order: 1, _id: 1 })
    .lean<{ _id: unknown; title?: string }[]>();
  const wanted = steps.find((step) => sameTitle(step.title ?? "", title));
  if (!wanted) {
    return failed(`Den Schritt „${title}“ gibt es in diesem Projekt nicht.`);
  }
  const stepId = String(wanted._id);
  if (stepId === currentStepId) return done("Der Schritt war schon gesetzt.");
  const before = await setWithAudit(
    Submit,
    { _id: submitId, currentStepId },
    { currentStepId: stepId },
    origin.actor,
    { entityType: "submit", entityId: submitId, submitId }
  );
  if (!before) return failed("Der Schritt wurde gerade geändert.");
  await emitEvent("stepChanged", {
    submitId,
    byUserId: null,
    stepId,
    previousStepId: currentStepId,
  });
  return done(`Schritt „${wanted.title}“ gesetzt.`, {
    kind: "step",
    from: currentStepId,
    to: stepId,
  });
}

async function askDay(
  action: Extract<ExtraAction, { kind: "askDay" }>,
  context: ProcessActionContext
): Promise<ActionResult> {
  const { project, now } = context;
  if (!project) return NO_PROJECT;
  if (!action.confirmed) return failed("Nicht bestätigt.");
  const submit = await Submit.findById(
    project.submitId,
    SERVICE_FIELDS
  ).lean<ProjectOfServices>();
  if (!submit) return NO_PROJECT;
  const days = await freeDaysFor(submit, {
    count: action.count,
    from: action.from,
    now,
  });
  if (!days.length) return failed("Im Kalender ist gerade kein Tag frei.");
  return requestThis(
    {
      kind: "date",
      to: "customer",
      title: action.title,
      hint: action.hint,
      days,
      reserves: action.reserves,
    },
    action.days,
    context
  );
}

const idFor = ({ runId, blockId }: ProcessActionContext, what: string) =>
  stableId(runId, blockId, what);

async function runExtra(
  action: ExtraAction,
  context: ProcessActionContext
): Promise<ActionResult> {
  switch (action.kind) {
    case "requestMissing":
      return action.to === "customer" && !action.confirmed
        ? failed("Nicht bestätigt.")
        : requestMissing(action, context);
    case "askDay":
      return askDay(action, context);
    case "offerDraft":
      return makeOfferDraft(context, idFor(context, "offer"));
    case "taskFor":
      return makeTask(action, context, idFor(context, "task"));
    case "setStep":
      return setStep(action.title, context);
    case "startProcess":
      return context.start(action.processId);
    case "webhook":
      return sendWebhook(
        action,
        {
          id: `${context.runId}-${context.blockId}`,
          process: context.process,
          submitId: context.submitId,
        },
        { now: context.now, ...(context.post ? { post: context.post } : {}) }
      );
  }
}

/** Never throws: what went wrong is part of the answer. */
export async function runProcessAction(
  action: ProcessAction,
  context: ProcessActionContext
): Promise<ActionResult> {
  if (!isExtraAction(action)) return runAction(action, context);
  try {
    return await runExtra(action, context);
  } catch (error) {
    console.error("PROCESS_ACTION_FAILED", context.runId, action.kind, error);
    return { ok: false, text: "Das hat nicht geklappt.", mayRetry: true };
  }
}
