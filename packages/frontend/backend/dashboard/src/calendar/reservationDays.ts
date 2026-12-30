/** Days of a reservation — pure, for the server and the forms. */
import { todayInVienna } from "../platform/inputs";

const shift = (day: string, days: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** The latest last day: the day before the Montage. Null if that is over. */
export function latestReservationEnd(
  startDate: string,
  now: Date = new Date()
): string | null {
  return startDate > todayInVienna(now) ? shift(startDate, -1) : null;
}

/**
 * The last day of a new reservation: `holdDays` from today, at the latest the
 * day before the Montage begins. Null if that is no longer possible.
 */
export function defaultReservationEnd(
  startDate: string,
  holdDays: number,
  now: Date = new Date()
): string | null {
  const latest = latestReservationEnd(startDate, now);
  const end = shift(todayInVienna(now), holdDays);
  return latest && end < latest ? end : latest;
}

/** The day the reminder goes out; null if the reservation is shorter. */
export function reminderDay(
  booking: { reservedUntil: string; createdAt: Date },
  daysBefore: number
): string | null {
  const day = shift(booking.reservedUntil, -daysBefore);
  return day > todayInVienna(new Date(booking.createdAt)) ? day : null;
}
