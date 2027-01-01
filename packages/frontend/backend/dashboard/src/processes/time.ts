/**
 * When an „Ablauf“ goes on: days begin in the morning of Austria, also when
 * the clocks change. Pure.
 */
import { addDays } from "../orders/stepDue";
import { todayInVienna } from "../platform/inputs";
import type { Late, WaitUntil } from "./blocks";

const HOUR_MS = 60 * 60 * 1000;

const PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Vienna",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** How far Austria is ahead of UTC at this moment, in milliseconds. */
function offsetAt(at: Date): number {
  const part = Object.fromEntries(
    PARTS.formatToParts(at).map(({ type, value }) => [type, Number(value)])
  );
  const local = Date.UTC(
    part.year,
    part.month - 1,
    part.day,
    part.hour,
    part.minute
  );
  return local - Math.floor(at.getTime() / 60_000) * 60_000;
}

/** This hour of this day in Austria. */
export function viennaTime(day: string, hour: number): Date {
  const wanted = new Date(`${day}T00:00:00Z`).getTime() + hour * HOUR_MS;
  // Twice: the first guess may lie on the other side of the change.
  const guess = wanted - offsetAt(new Date(wanted));
  return new Date(wanted - offsetAt(new Date(guess)));
}

/** In the morning, so many days from now. */
export const morningIn = (days: number, now: Date, hour: number): Date =>
  viennaTime(addDays(todayInVienna(now), days), hour);

export const lateAt = (
  late: Pick<Late, "days"> | null,
  since: Date,
  hour: number
): Date | null => (late ? morningIn(late.days, since, hour) : null);

/**
 * When a „Warten“ with a day is over; null while the day is not known yet.
 * `day`: of the Montage or the own field, as it is now.
 */
export function untilAt(
  until: WaitUntil,
  since: Date,
  hour: number,
  day: string | null
): Date | null {
  if (until.kind === "duration") {
    return until.unit === "hours"
      ? new Date(since.getTime() + until.amount * HOUR_MS)
      : morningIn(until.amount, since, hour);
  }
  if (until.kind !== "date") return null;
  const wanted = until.of === "day" ? until.day : day;
  return wanted
    ? viennaTime(addDays(wanted, until.of === "day" ? 0 : until.offset), hour)
    : null;
}

export const earliest = (...times: (Date | null)[]): Date | null =>
  times.reduce<Date | null>(
    (first, time) => (time && (!first || time < first) ? time : first),
    null
  );

/** Tried again after these; then somebody has to look. */
const RETRY_MS = [15 * 60_000, 3 * HOUR_MS] as const;
export const MAX_TRIES = RETRY_MS.length + 1;

export const retryAt = (tries: number, now: Date): Date | null =>
  tries < MAX_TRIES
    ? new Date(now.getTime() + RETRY_MS[Math.max(tries, 1) - 1])
    : null;
