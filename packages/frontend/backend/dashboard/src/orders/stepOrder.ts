/** Moving steps up and down — pure. */

/**
 * The ids after moving one step by one place, or null at the ends of the
 * list or if the step is not in it.
 */
export function movedStep(
  ids: readonly string[],
  stepId: string,
  direction: "up" | "down"
): string[] | null {
  const from = ids.indexOf(stepId);
  const to = from + (direction === "up" ? -1 : 1);
  if (from === -1 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/**
 * The new places of all steps of an Anfrage, or null if the list from the
 * page is not exactly these steps (somebody added or deleted one meanwhile).
 */
export function stepPlaces(
  sent: unknown,
  existingIds: readonly string[]
): { id: string; order: number }[] | null {
  if (!Array.isArray(sent) || sent.length !== existingIds.length) return null;
  const existing = new Set(existingIds);
  const unique = new Set(sent);
  if (unique.size !== sent.length || !sent.every((id) => existing.has(id))) {
    return null;
  }
  return sent.map((id: string, index) => ({ id, order: index + 1 }));
}
