/**
 * Hours worked on site: a day, how many people, from–to, break — pure.
 * What a Zusatzleistung took stands there, not here.
 */
import {
  isDayKey,
  isObject,
  readNumber,
  readText,
  todayInVienna,
} from "../platform/inputs";

export const WORK_LIMITS = {
  persons: 30,
  km: 2_000,
  names: 200,
  note: 500,
} as const;

export interface WorkTimeInput {
  day: string;
  persons: number;
  /** Who, as typed: „Anna, Ben“. */
  names: string;
  /** "07:30" */
  from: string;
  to: string;
  breakMinutes: number;
  /** Driven for this day, both ways. */
  km: number;
  note: string;
}

/** "07:30" → 450; null if it is no time of day. */
export function minutesOf(time: unknown): number | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(readText(time));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

const timeKey = (minutes: number): string =>
  [Math.floor(minutes / 60), minutes % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");

/** Two digits after the comma: a quarter of an hour stays exact. */
export const roundHours = (hours: number): number =>
  Math.round(hours * 100) / 100;

/** Hours of all people together: 2 people, 8 h each → 16. */
export function personHours(
  time: Pick<WorkTimeInput, "from" | "to" | "breakMinutes" | "persons">
): number {
  const minutes =
    (minutesOf(time.to) ?? 0) - (minutesOf(time.from) ?? 0) - time.breakMinutes;
  return roundHours((Math.max(0, minutes) / 60) * time.persons);
}

/** „16,5 Stunden“ */
export const hoursLabel = (hours: number): string =>
  hours === 1
    ? "1 Stunde"
    : `${hours.toLocaleString("de-AT", { maximumFractionDigits: 2 })} Stunden`;

/** The day of the work: a real one, not in the future. */
export function parseWorkDay(
  value: unknown,
  today: string = todayInVienna()
): { value: string } | { error: string } {
  if (!isDayKey(value)) return { error: "Bitte den Tag wählen." };
  return value > today ? { error: "Der Tag liegt in der Zukunft." } : { value };
}

export function parsePersons(
  value: unknown
): { value: number } | { error: string } {
  const persons = readNumber(value);
  return persons === null ||
    !Number.isInteger(persons) ||
    persons < 1 ||
    persons > WORK_LIMITS.persons
    ? {
        error: `Bitte eintragen, wie viele Personen es waren (1 bis ${WORK_LIMITS.persons}).`,
      }
    : { value: persons };
}

/** Empty counts as 0. */
export function parseKm(value: unknown): { value: number } | { error: string } {
  const isEmpty = value === undefined || value === null || value === "";
  const km = isEmpty ? 0 : readNumber(value);
  return km === null || km < 0 || km > WORK_LIMITS.km
    ? { error: "Bitte die Kilometer prüfen." }
    : { value: Math.round(km * 10) / 10 };
}

export function parseWorkTime(
  body: unknown,
  today?: string
): { value: WorkTimeInput } | { error: string } {
  const input = isObject(body) ? body : {};
  const day = parseWorkDay(input.day, today);
  if ("error" in day) return day;
  const persons = parsePersons(input.persons);
  if ("error" in persons) return persons;
  const from = minutesOf(input.from);
  const to = minutesOf(input.to);
  if (from === null || to === null) {
    return { error: "Bitte Beginn und Ende eintragen." };
  }
  if (to <= from) return { error: "Das Ende muss nach dem Beginn liegen." };
  const isEmpty = input.breakMinutes === undefined || input.breakMinutes === "";
  const pause = isEmpty ? 0 : readNumber(input.breakMinutes);
  if (pause === null || !Number.isInteger(pause) || pause < 0) {
    return { error: "Bitte die Pause in Minuten eintragen." };
  }
  if (pause >= to - from) {
    return { error: "Die Pause ist länger als die Arbeitszeit." };
  }
  const km = parseKm(input.km);
  if ("error" in km) return km;
  return {
    value: {
      day: day.value,
      persons: persons.value,
      names: readText(input.names).slice(0, WORK_LIMITS.names),
      from: timeKey(from),
      to: timeKey(to),
      breakMinutes: pause,
      km: km.value,
      note: readText(input.note).slice(0, WORK_LIMITS.note),
    },
  };
}

/** The office, and who wrote it down. */
export const mayEditWorkTime = (
  actor: { mayManage: boolean; dbUserId: string },
  time: { createdBy: string }
): boolean => actor.mayManage || actor.dbUserId === time.createdBy;
