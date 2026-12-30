/**
 * The current step of an Anfrage — pure helpers, no database.
 *
 * The status of an Anfrage is the step it is at right now: the admin (or
 * whoever may change the status, "all:status") marks one step as current,
 * and its title is shown as the status in "Alle Anfragen" and on top of the
 * project. `submit.currentStepId` points to it; the routes add the step's
 * title and status badge as `currentStep`.
 *
 * A deleted step must not stay current: a route that deletes steps has to
 * call clearDeletedCurrentStep (api/dashboard/_currentStep.ts). There is no
 * such route yet. A step that is gone anyway (removed in the database) is
 * simply not shown as current (see attachCurrentSteps).
 */
import { toObjectIdString } from "./submitInput";

export interface StepLike {
  _id: unknown;
  submitId?: unknown;
  title?: string | null;
  status?: { message?: string; code?: string; color?: string } | null;
}

export interface CurrentStepView {
  _id: string;
  title: string;
  status: { message?: string; code?: string; color?: string } | null;
}

/** May this step be the current step of this Anfrage? */
export function isStepOfSubmit(
  step: Pick<StepLike, "submitId"> | null | undefined,
  submitId: unknown
): boolean {
  const wanted = toObjectIdString(submitId);
  return !!step && !!wanted && toObjectIdString(step.submitId) === wanted;
}

/** Ids of the current steps of these Anfragen, each once (for one query). */
export function currentStepIdsOf(
  submits: { currentStepId?: unknown }[]
): string[] {
  const ids = new Set<string>();
  for (const submit of submits) {
    const id = toObjectIdString(submit.currentStepId);
    if (id) ids.add(id);
  }
  return Array.from(ids);
}

/**
 * Each Anfrage with `currentStep`: title and badge of its current step, or
 * null if it has none, the step is gone or belongs to another Anfrage.
 */
export function attachCurrentSteps<
  T extends { _id?: unknown; currentStepId?: unknown },
>(
  submits: T[],
  steps: StepLike[]
): (T & { currentStep: CurrentStepView | null })[] {
  const byId = new Map<string, StepLike>();
  for (const step of steps) {
    const id = toObjectIdString(step._id);
    if (id) byId.set(id, step);
  }
  return submits.map((submit) => {
    const id = toObjectIdString(submit.currentStepId);
    const step = id ? byId.get(id) : undefined;
    const currentStep =
      id && step && isStepOfSubmit(step, submit._id)
        ? {
            _id: id,
            title: (step.title ?? "").trim() || "Schritt ohne Titel",
            status: step.status ?? null,
          }
        : null;
    return { ...submit, currentStep };
  });
}

/**
 * Filter and update that clear the current step of an Anfrage when that
 * step is deleted. The filter matches nothing if another step is current,
 * so deleting any other step leaves the status alone. Null for broken ids.
 */
export function clearCurrentStepChange(
  submitId: unknown,
  stepId: unknown
): {
  filter: { _id: string; currentStepId: string };
  update: { currentStepId: null };
} | null {
  const submit = toObjectIdString(submitId);
  const step = toObjectIdString(stepId);
  if (!submit || !step) return null;
  return {
    filter: { _id: submit, currentStepId: step },
    update: { currentStepId: null },
  };
}
