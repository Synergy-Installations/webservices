/** The step „Auftragsannahme“ after an acceptance. Pure. */

interface StepLike {
  _id?: unknown;
  title?: unknown;
}

const titleOf = (step: StepLike | undefined): string =>
  typeof step?.title === "string" ? step.title.trim() : "";

/**
 * The step to go to once an offer is accepted, or null if the Anfrage is
 * there already or has no such step.
 */
export function orderStep(
  steps: readonly StepLike[],
  currentStepId: string | null
): { current: string; next: { _id: string; title: string } } | null {
  const next = steps.findIndex((step) =>
    /auftragsannahme|auftrag annehmen/i.test(titleOf(step))
  );
  const current = steps.findIndex((step) => String(step._id) === currentStepId);
  if (next < 0 || current >= next) return null;
  return {
    current: titleOf(steps[current]) || "Angebot",
    next: { _id: String(steps[next]._id), title: titleOf(steps[next]) },
  };
}
