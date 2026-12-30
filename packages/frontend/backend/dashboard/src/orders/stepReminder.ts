/**
 * Whom to remind today and of what — pure. Reading, sending and the note
 * that somebody got today's mail: stepReminderRun.ts.
 */
import { addDays, byDueDate, dueState } from "./stepDue";

export type ReminderMode = "off" | "dry-run" | "on";

/** STEP_DUE_REMINDER: anything but "on" and "dry-run" means off. */
export function parseReminderMode(value: string | undefined): ReminderMode {
  const mode = value?.trim().toLowerCase();
  return mode === "on" || mode === "dry-run" ? mode : "off";
}

export interface DueStep {
  _id: string;
  submitId: string;
  title: string;
  dueDate: string;
  assigneeId: string;
}

/**
 * The due steps of each person, most urgent first: overdue, today and in the
 * next `daysBefore` days. Finished steps are left out.
 */
export function remindersByPerson(
  steps: readonly DueStep[],
  doneIds: ReadonlySet<string>,
  today: string,
  daysBefore: number
): Map<string, (DueStep & { isOverdue: boolean })[]> {
  const until = addDays(today, daysBefore);
  const byPerson = new Map<string, (DueStep & { isOverdue: boolean })[]>();
  for (const step of [...steps].sort(byDueDate)) {
    if (doneIds.has(step._id) || step.dueDate > until) continue;
    const state = dueState(step, today);
    if (state === "none") continue;
    byPerson.set(step.assigneeId, [
      ...(byPerson.get(step.assigneeId) ?? []),
      { ...step, isOverdue: state === "overdue" },
    ]);
  }
  return byPerson;
}
