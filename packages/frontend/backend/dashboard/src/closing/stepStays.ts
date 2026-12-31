/** How long an Anfrage was on each step, out of the Protokoll — pure. */
import { daysBetween } from "./evaluationRows";
import type { ProjectFacts } from "./projects";

/** The Anfrage came from one step to another; null: no step. */
export interface StepMove {
  day: string;
  before: string | null;
  after: string | null;
}

/**
 * One entry for each step it has left for good, with all its days there. The
 * first step counts from the day the Anfrage came in, the last one until the
 * project was closed. `moves`: the oldest first.
 */
export function stepStays(
  {
    submitId,
    createdDay,
    closedDay,
  }: Pick<ProjectFacts, "submitId" | "createdDay" | "closedDay">,
  moves: readonly StepMove[]
): { submitId: string; stepId: string; days: number; leftDay: string }[] {
  const left = new Map<string, { days: number; leftDay: string }>();
  let current = moves[0]?.before ?? null;
  let since = createdDay;
  const leave = (day: string) => {
    if (!current) return;
    left.set(current, {
      days:
        (left.get(current)?.days ?? 0) + Math.max(daysBetween(since, day), 0),
      leftDay: day,
    });
  };
  for (const { day, after } of moves) {
    // „Closed“ was the end, whatever somebody clicked on afterwards.
    if (closedDay && day > closedDay) break;
    if (after === current) continue;
    leave(day);
    current = after;
    since = day;
  }
  if (closedDay) leave(closedDay);
  // Still there, maybe for the second time: it has not left yet.
  else if (current) left.delete(current);
  return Array.from(left, ([stepId, stay]) => ({ submitId, stepId, ...stay }));
}
