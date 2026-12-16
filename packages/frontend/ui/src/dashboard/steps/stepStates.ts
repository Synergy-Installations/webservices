/**
 * Where the steps of an Anfrage stand, for the timeline and the page of one
 * step — pure, so it can be tested without React. The current step is the
 * status of the Anfrage: the steps before it are done, the ones after it open.
 */

export type StepState = "done" | "current" | "open";

/** The state in a word: never shown by colour or icon alone. */
export const STEP_STATE_LABELS: Record<StepState, string> = {
  done: "Erledigt",
  current: "Läuft gerade",
  open: "Offen",
};

interface StepLike {
  _id?: unknown;
}

const indexOfStep = (
  steps: readonly StepLike[],
  stepId: string | null | undefined
): number =>
  stepId ? steps.findIndex((step) => String(step._id) === String(stepId)) : -1;

/**
 * State of each step, in the order of `steps`. Without a current step in the
 * list (none is set, or the user does not see it) nothing is known: null.
 */
export function stepStates(
  steps: readonly StepLike[],
  currentStepId: string | null | undefined
): (StepState | null)[] {
  const current = indexOfStep(steps, currentStepId);
  return steps.map((_, index) => {
    if (current === -1) return null;
    if (index < current) return "done";
    return index === current ? "current" : "open";
  });
}

/** From this many done steps on, the timeline folds them away. */
export const FOLD_DONE_FROM = 3;

/** How many steps at the top of the timeline are folded away. */
export function foldedDoneSteps(states: readonly (StepState | null)[]): number {
  const done = states.filter((state) => state === "done").length;
  return done >= FOLD_DONE_FROM ? done : 0;
}

export function foldLabel(count: number, isOpen: boolean): string {
  return isOpen
    ? "Erledigte Schritte ausblenden"
    : `${count} erledigte Schritte anzeigen`;
}

/** The steps before and after one step; null at the ends or if unknown. */
export function stepNeighbours<T extends StepLike>(
  steps: readonly T[],
  stepId: string
): { previous: T | null; next: T | null } {
  const index = indexOfStep(steps, stepId);
  if (index === -1) return { previous: null, next: null };
  return {
    previous: steps[index - 1] ?? null,
    next: steps[index + 1] ?? null,
  };
}

/**
 * Where "Erledigt, weiter zu …" leads. Only for who may set the current step
 * and sees every step: in a shorter list the next one could skip steps.
 */
export function advanceTarget<T extends StepLike>({
  steps,
  currentStepId,
  maySetStep,
  seesAllSteps,
}: {
  steps: readonly T[];
  currentStepId: string | null | undefined;
  maySetStep: boolean;
  seesAllSteps: boolean;
}): T | null {
  if (!maySetStep || !seesAllSteps) return null;
  const current = indexOfStep(steps, currentStepId);
  return current === -1 ? null : (steps[current + 1] ?? null);
}

/**
 * Whether "Schritt hinzufügen" is offered. The server lets everyone add steps
 * who may write in the Anfrage, also the customer who sent it. The customer is
 * not offered it: the steps are planned by SYNERGIE.
 */
export function offersAddStep({
  mayEdit,
  isCustomer,
  mayWriteAllSteps,
  mayCreateProjects,
}: {
  /** Admin, member with "Schreiben" or the customer who sent the Anfrage. */
  mayEdit: boolean;
  isCustomer: boolean;
  /** "all:*" or "all:steps". */
  mayWriteAllSteps: boolean;
  /** "all:*" or "submit:*": may have entered an Anfrage with their own e-mail. */
  mayCreateProjects: boolean;
}): boolean {
  if (mayWriteAllSteps) return true;
  return mayEdit && (!isCustomer || mayCreateProjects);
}
