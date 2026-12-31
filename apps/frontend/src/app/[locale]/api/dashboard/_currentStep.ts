import ProjectClosing from "@com.synergy/frontend-backend-dashboard/models/projectClosing";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import {
  attachCurrentSteps,
  clearCurrentStepChange,
  currentStepIdsOf,
  CurrentStepView,
  StepLike,
} from "@com.synergy/frontend-backend-dashboard/currentStep";
import { emitEvent } from "@com.synergy/frontend-backend-dashboard/platform/events";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { setWithAudit } from "./_audit";

/**
 * A document as the routes sent it before: `toJSON()`, like `JSON.stringify`
 * does. Not `toObject()`: that keeps Mongoose Maps, and the answers of an
 * Anfrage (`data`) would arrive as `{}`.
 */
function toPlain<T>(doc: T): T {
  const value = doc as { toJSON?: () => T };
  return typeof value?.toJSON === "function" ? value.toJSON() : doc;
}

/** What the routes add to say where an Anfrage stands. */
interface Standing {
  currentStep: CurrentStepView | null;
  /** The office closed the project, at whatever step it was. */
  isClosed: boolean;
}

/** The ids of those the office has closed. */
async function closedAmong(submits: { _id?: unknown }[]): Promise<Set<string>> {
  if (!submits.length || !(await isFeatureOn("projectClosing"))) {
    return new Set();
  }
  const closed = await ProjectClosing.find(
    {
      submitId: { $in: submits.map(({ _id }) => _id) },
      closedAt: { $ne: null },
    },
    "submitId"
  ).lean<{ submitId: unknown }[]>();
  return new Set(closed.map(({ submitId }) => String(submitId)));
}

/**
 * Anfragen with `currentStep` (title and badge of their current step) and
 * `isClosed`, one query each for all of them.
 */
export async function withCurrentSteps<
  T extends { _id?: unknown; currentStepId?: unknown },
>(submits: T[]): Promise<(T & Standing)[]> {
  const plain = submits.map(toPlain);
  const ids = currentStepIdsOf(plain);
  const [steps, closed] = await Promise.all([
    ids.length
      ? Step.find({ _id: { $in: ids } }, "title status submitId").lean<
          StepLike[]
        >()
      : [],
    closedAmong(plain),
  ]);
  return attachCurrentSteps(plain, steps).map((submit) => ({
    ...submit,
    isClosed: closed.has(String(submit._id)),
  }));
}

/** One Anfrage with `currentStep` and `isClosed`. */
export async function withCurrentStep<
  T extends { _id?: unknown; currentStepId?: unknown },
>(submit: T): Promise<T & Standing> {
  const [result] = await withCurrentSteps([submit]);
  return result;
}

/**
 * Says that another step counts now, if it does. `before`: the answer of
 * `setWithAudit`, `stepId`: what was asked for, if anything.
 */
export async function emitStepChange(
  submitId: string,
  before: Record<string, unknown> | null,
  stepId: unknown,
  { dbUserId }: Pick<AccessContext, "dbUserId">
): Promise<void> {
  const previousStepId = before?.currentStepId
    ? String(before.currentStepId)
    : null;
  if (!before || !stepId || String(stepId) === previousStepId) return;
  await emitEvent("stepChanged", {
    submitId,
    byUserId: dbUserId,
    stepId: String(stepId),
    previousStepId,
  });
}

/**
 * Call after a step is deleted: if it was the current step of its Anfrage,
 * the Anfrage has no current step any more (in the Änderungsprotokoll).
 * Nothing happens if another step is current.
 */
export async function clearDeletedCurrentStep(
  submitId: string,
  stepId: string,
  actor: Pick<AccessContext, "userId" | "dbUserId">
): Promise<void> {
  const change = clearCurrentStepChange(submitId, stepId);
  if (!change) return;
  await setWithAudit(Submit, change.filter, change.update, actor, {
    entityType: "submit",
    entityId: submitId,
    submitId,
  });
}
