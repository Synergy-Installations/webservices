/**
 * „Firma schließen“ — pure: how long there is to think again, what stands in
 * the way, and how the list of what goes and what stays reads. An admin asks
 * for it, the operator deletes (closingStore.ts, deletion.ts).
 */
import { formatDay, todayInVienna } from "../platform/inputs";

export const MAX_CLOSING_REASON = 1_000;

/** Invoices have to be kept so long, from the end of the year on. */
export const KEPT_YEARS = 7;

/** One line of the list: a kind of data and how much of it there is. */
export interface EndRow {
  /** „Rechnungen“ */
  name: string;
  goes: number;
  stays: number;
  /** Why something stays; empty if nothing does. */
  why: string;
}

/** For the admins of the company. */
export interface ClosingPage {
  company: string;
  closing: ClosingView | null;
  /** How long they can think again. */
  days: number;
  /** Why it cannot be asked for right now. */
  whyNot: string | null;
  list: EndRow[];
}

export interface ClosingView {
  /** ISO times. */
  askedAt: string;
  askedBy: string;
  reason: string;
  deleteFrom: string;
}

/** For the operator. */
export interface DeletionPage {
  closing: ClosingView | null;
  /** Why it cannot be deleted right now. */
  whyNot: string | null;
  deletion: {
    startedAt: string;
    finishedAt: string | null;
    /** „YYYY-MM-DD“ */
    keptUntil: string | null;
    areFilesGone: boolean;
  } | null;
  list: EndRow[];
}

const DAY = 24 * 60 * 60 * 1000;

export const deleteFrom = (askedAt: Date, days: number): Date =>
  new Date(askedAt.getTime() + days * DAY);

/** The last day on which the invoices of a company deleted now are kept. */
export const keptUntil = (now: Date): string =>
  `${Number(todayInVienna(now).slice(0, 4)) + KEPT_YEARS}-12-31`;

export const isKeptTimeOver = (until: string | null, now: Date): boolean =>
  !!until && todayInVienna(now) > until;

/** What of a subscription matters here. */
export interface RunningPlan {
  isRunning: boolean;
  /** Cancelled: it ends by itself, nothing more is charged. */
  isCancelled: boolean;
}

const staysPaid = (plan: RunningPlan | null): boolean =>
  !!plan?.isRunning && !plan.isCancelled;

export const whyNoClosing = (plan: RunningPlan | null): string | null =>
  staysPaid(plan)
    ? "Ihr Abo läuft noch. Bitte kündigen Sie es zuerst bei „Einstellungen“ unter „Abo“."
    : null;

/** Why the operator cannot delete the company right now; null if they can. */
export function whyNoDeletion(
  {
    closing,
    deletion,
    plan,
  }: {
    closing: { deleteFrom: Date } | null;
    deletion: { finishedAt: Date | null; keptUntil: string | null } | null;
    plan: RunningPlan | null;
  },
  now: Date
): string | null {
  if (deletion) {
    // Begun: it goes on, whatever happened since.
    if (!deletion.finishedAt) return null;
    if (isKeptTimeOver(deletion.keptUntil, now)) return null;
    return deletion.keptUntil
      ? `Die Daten sind gelöscht. Was aufbewahrt werden muss, lässt sich nach dem ${formatDay(deletion.keptUntil)} löschen.`
      : "Von dieser Firma ist nichts mehr da.";
  }
  if (!closing) {
    return "Dafür muss die Firma es wollen: Einer ihrer Administratoren beantragt es bei „Einstellungen“ unter „Daten“.";
  }
  const from = new Date(closing.deleteFrom);
  if (from > now) {
    return `Bis ${formatDay(todayInVienna(from))} kann die Firma es sich noch anders überlegen.`;
  }
  return staysPaid(plan)
    ? "Das Abo der Firma läuft noch. Sie muss es zuerst kündigen."
    : null;
}

const letters = (text: string): string =>
  text.trim().replace(/\s+/g, " ").toLowerCase();

/** Typed by hand before a company is deleted. */
export const isSameName = (typed: string, name: string): boolean =>
  !!letters(typed) && letters(typed) === letters(name);

/** What there is at all, as two lists. */
export const splitList = (
  list: readonly EndRow[]
): { goes: EndRow[]; stays: EndRow[] } => ({
  goes: list.filter(({ goes }) => goes > 0),
  stays: list.filter(({ stays }) => stays > 0),
});
