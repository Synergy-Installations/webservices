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

/**
 * Anfragen with `currentStep` (title and badge of their current step), all
 * steps in one query.
 */
export async function withCurrentSteps<
  T extends { _id?: unknown; currentStepId?: unknown },
>(submits: T[]): Promise<(T & { currentStep: CurrentStepView | null })[]> {
  const plain = submits.map(toPlain);
  const ids = currentStepIdsOf(plain);
  const steps = ids.length
    ? await Step.find({ _id: { $in: ids } }, "title status submitId").lean<
        StepLike[]
      >()
    : [];
  return attachCurrentSteps(plain, steps);
}

/** One Anfrage with `currentStep`. */
export async function withCurrentStep<
  T extends { _id?: unknown; currentStepId?: unknown },
>(submit: T): Promise<T & { currentStep: CurrentStepView | null }> {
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
