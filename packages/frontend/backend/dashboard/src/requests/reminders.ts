/** When to remind of what is still missing. Pure. */
import { addDays } from "../orders/stepDue";
import { daysBetween, isOpen, type StoredRequest } from "./request";

/** From the settings of „Fehlendes anfordern“. */
export interface ReminderSettings {
  /** Days before the deadline; 0: not before. */
  remindBefore: number;
  /** Days between two reminders afterwards. */
  remindEvery: number;
  /** So many afterwards; 0: none. */
  remindCount: number;
}

/**
 * - soon: the deadline is near;
 * - late: it is over, or there was none and nobody has answered;
 * - giveUp: nobody is reminded any more, the office should ask.
 */
export type Reminder = "soon" | "late" | "giveUp";

type Waiting = Pick<
  StoredRequest,
  "state" | "dueDate" | "askedOn" | "reminders" | "remindedOn" | "gaveUpOn"
>;

/** Null: not today. Each request is reminded of at most once a day. */
export function reminderFor(
  request: Waiting,
  { remindBefore, remindEvery, remindCount }: ReminderSettings,
  today: string
): Reminder | null {
  const { dueDate, askedOn, remindedOn, reminders, gaveUpOn } = request;
  // Never on the day somebody was asked anyway.
  if (!isOpen(request.state) || remindedOn === today || askedOn >= today) {
    return null;
  }
  if (dueDate && today <= dueDate) {
    const from = addDays(dueDate, -remindBefore);
    return remindBefore > 0 &&
      today >= from &&
      askedOn < from &&
      (!remindedOn || remindedOn < from)
      ? "soon"
      : null;
  }
  // The first one right after the deadline, the others with some distance.
  const last = reminders || !dueDate ? (remindedOn ?? askedOn) : null;
  if (last && daysBetween(last, today) < remindEvery) return null;
  if (reminders < remindCount) return "late";
  return gaveUpOn ? null : "giveUp";
}

/** Nobody is written to at night, whatever the settings say. */
const LAST_HOUR = 20;
export const mayRemindAt = (hour: number, fromHour: number): boolean =>
  hour >= Math.max(fromHour, 7) && hour < LAST_HOUR;
