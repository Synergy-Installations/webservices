/** Words and groups for Montagetermine — pure, for all pages that show them. */
import type { CalendarBooking } from "@com.synergy/frontend-backend-dashboard/calendarApi";
import {
  formatDay,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { isPowerMissing } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";

const PROBLEMS: Record<string, string> = {
  SLOT_TAKEN:
    "Diese Tage wurden gerade vergeben. Bitte wählen Sie andere Tage.",
  ALREADY_BOOKED:
    "Diese Anfrage hat inzwischen schon einen Termin. Bitte laden Sie die Seite neu.",
  HOLD_EXPIRED:
    "Die Reservierung ist abgelaufen. Bitte planen Sie den Termin neu.",
  TARGET_TEAM_BUSY: "Dieses Team ist an den Tagen schon belegt.",
  EQUIPMENT_TAKEN:
    "Ein Gerät ist an diesen Tagen schon vergeben. Bitte wählen Sie neu.",
  EQUIPMENT_NOT_FOUND:
    "Ein Gerät gibt es nicht mehr. Bitte laden Sie die Seite neu.",
  OUTSIDE_WINDOW:
    "Dieser Tag ist nicht mehr buchbar. Bitte wählen Sie andere Tage.",
  ADDRESS_MISSING:
    "Für den Termin fehlt die Adresse. Bitte im Projekt bei „Alle Angaben“ unter „Projektadresse“ eintragen und speichern.",
  INVALID_RESERVATION_END:
    "Die Reservierung muss vor dem ersten Montagetag enden.",
  INVALID_TEAMS: "Dieses Montageteam gibt es nicht mehr. Bitte neu wählen.",
  TEAM_NOT_FOUND: "Dieses Montageteam gibt es nicht mehr. Bitte neu wählen.",
  BOOKING_NOT_FOUND:
    "Diesen Termin gibt es nicht mehr. Bitte laden Sie die Seite neu.",
};

/** What went wrong, in a sentence; never a code. */
export function bookingProblem(error: unknown, otherwise: string): string {
  const data = isObject(error) && isObject(error.data) ? error.data : {};
  // „Kran ist am 12.01.2027 schon vergeben.“
  if (typeof data.message === "string" && data.message) return data.message;
  const text = typeof data.error === "string" ? data.error : "";
  if (PROBLEMS[text]) return PROBLEMS[text];
  // Sentences of the server end with a full stop, codes do not.
  return text.endsWith(".") ? text : otherwise;
}

/** „9,5 kWp“ or „Leistung fehlt“ */
export const powerLabel = (kWp: number | null | undefined): string =>
  isPowerMissing(kWp)
    ? "Leistung fehlt"
    : `${(kWp as number).toLocaleString("de-AT")} kWp`;

/** How big the job is, in the words of what it is about. */
export const sizeLabel = (booking: {
  kWp?: number | null;
  size?: string;
}): string => booking.size || powerLabel(booking.kWp);

export const workingDaysLabel = (count: number): string =>
  `${count} ${count === 1 ? "Arbeitstag" : "Arbeitstage"}`;

export const reservedLabel = (booking: {
  status?: string;
  reservedUntil?: string;
}): string | null =>
  booking.status === "reserved" && booking.reservedUntil
    ? `Reserviert bis ${formatDay(booking.reservedUntil)}`
    : null;

type Responses = CalendarBooking["teamResponses"];

export const responseOf = (responses: Responses, teamId: string) =>
  (responses ?? []).find((entry) => String(entry.teamId) === teamId) ?? null;

/** In front of the customer's name in the calendar. */
export function eventPrefix(
  booking: Pick<CalendarBooking, "status" | "reservedUntil" | "teamResponses">,
  teamId: string,
  { isOffice }: { isOffice: boolean },
  t: Translate = asWritten
): string {
  const status = responseOf(booking.teamResponses, teamId)?.status;
  return [
    reservedLabel(booking),
    status === "declined" ? "Abgelehnt" : null,
    status === "pending"
      ? isOffice
        ? "Nicht bestätigt"
        : "Bitte bestätigen"
      : null,
  ]
    .filter(Boolean)
    .map((text) => `${t(text)} · `)
    .join("");
}

export interface AppointmentGroups<T> {
  today: T[];
  week: T[];
  later: T[];
}

/** How far the list looks ahead; the day after 28.02. for a 29.02. */
export const oneYearAfter = (day: string): string =>
  `${Number(day.slice(0, 4)) + 1}${day.slice(4)}`.replace("-02-29", "-03-01");

/** Last day of the week of `day`, a Sunday. */
function endOfWeek(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + ((7 - date.getUTCDay()) % 7));
  return date.toISOString().slice(0, 10);
}

/**
 * „Heute“, „Diese Woche“, „Später“ by the next day somebody works there.
 * What is over is left out.
 */
export function groupAppointments<T extends { workingDays: string[] }>(
  bookings: readonly T[],
  today: string
): AppointmentGroups<T> {
  const groups: AppointmentGroups<T> = { today: [], week: [], later: [] };
  const sunday = endOfWeek(today);
  const next = (booking: T) =>
    [...booking.workingDays].sort().find((day) => day >= today) ?? "";
  for (const booking of [...bookings].sort((a, b) =>
    next(a).localeCompare(next(b))
  )) {
    const day = next(booking);
    if (!day) continue;
    if (day === today) groups.today.push(booking);
    else if (day <= sunday) groups.week.push(booking);
    else groups.later.push(booking);
  }
  return groups;
}

export const mapsUrl = (address: string): string =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
