/**
 * Until when a step has to be done, and whose turn it is — pure. Days are
 * "YYYY-MM-DD" in Austria (platform/inputs.ts), so neither the time zone of
 * the server nor summer time moves them.
 */
import {
  formatDay,
  isDayKey,
  isDocumentId,
  isObject,
} from "../platform/inputs";

export type DueState = "overdue" | "today" | "week" | "later" | "none";

export const DUE_LABELS: Record<DueState, string> = {
  overdue: "Überfällig",
  today: "Heute fällig",
  week: "Diese Woche",
  later: "Später",
  none: "Ohne Frist",
};

/** `days` after a day, "YYYY-MM-DD". */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The Sunday of the week of this day. */
export function endOfWeek(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, weekday === 0 ? 0 : 7 - weekday);
}

/** Where a step stands against its date. A finished step is never late. */
export function dueState(
  step: { dueDate?: unknown; isDone?: boolean },
  today: string
): DueState {
  const { dueDate } = step;
  if (step.isDone || !isDayKey(dueDate)) return "none";
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  return dueDate <= endOfWeek(today) ? "week" : "later";
}

/** „Überfällig seit 03.01.2027“, „Heute fällig“, „Fällig am 05.01.2027“ */
export function dueLabel(dueDate: unknown, today: string): string {
  if (!isDayKey(dueDate)) return "";
  const state = dueState({ dueDate }, today);
  if (state === "overdue") return `Überfällig seit ${formatDay(dueDate)}`;
  return state === "today"
    ? DUE_LABELS.today
    : `Fällig am ${formatDay(dueDate)}`;
}

/**
 * Date and responsible person as the page sends them: only what is in the
 * body changes, null takes it away.
 */
export function parseStepPlan(
  body: unknown
):
  | { value: { dueDate?: string | null; assigneeId?: string | null } }
  | { error: string } {
  const input = isObject(body) ? body : {};
  const value: { dueDate?: string | null; assigneeId?: string | null } = {};
  if ("dueDate" in input) {
    if (input.dueDate === null || input.dueDate === "") value.dueDate = null;
    else if (isDayKey(input.dueDate)) value.dueDate = input.dueDate;
    else return { error: "Bitte ein gültiges Datum wählen." };
  }
  if ("assigneeId" in input) {
    if (input.assigneeId === null || input.assigneeId === "") {
      value.assigneeId = null;
    } else if (isDocumentId(input.assigneeId)) {
      value.assigneeId = input.assigneeId.toLowerCase();
    } else return { error: "Bitte eine Person aus der Liste wählen." };
  }
  return { value };
}

export interface OrderedStep {
  _id: unknown;
  submitId: unknown;
  order?: number;
}

/**
 * Steps that are done: all before the current one of their Anfrage (as in
 * the list, ordered by place and then by id).
 */
export function doneStepIds(
  steps: readonly OrderedStep[],
  currentStepIds: ReadonlyMap<string, string | null>
): Set<string> {
  const bySubmit = new Map<string, OrderedStep[]>();
  for (const step of steps) {
    const key = String(step.submitId);
    bySubmit.set(key, [...(bySubmit.get(key) ?? []), step]);
  }
  const done = new Set<string>();
  bySubmit.forEach((list, submitId) => {
    const currentId = currentStepIds.get(submitId);
    if (!currentId) return;
    const sorted = [...list].sort(
      (a, b) =>
        (a.order ?? 0) - (b.order ?? 0) ||
        String(a._id).localeCompare(String(b._id))
    );
    const current = sorted.findIndex((step) => String(step._id) === currentId);
    sorted
      .slice(0, Math.max(current, 0))
      .forEach((step) => done.add(String(step._id)));
  });
  return done;
}

/** Overdue first, then by date; steps without a date last. */
export const byDueDate = (
  a: { dueDate?: string | null },
  b: { dueDate?: string | null }
): number =>
  (a.dueDate || "9999-12-31").localeCompare(b.dueDate || "9999-12-31");
