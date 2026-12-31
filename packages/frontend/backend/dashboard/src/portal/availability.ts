/**
 * When a company has people free. It says how many it has on which weekday
 * and when it is different; what is taken comes from its own appointments
 * and its jobs. Others only ever learn „frei“, „teilweise“ or „voll“, and
 * never why. Pure, also for the browser.
 */
import { isDayKey, isObject } from "../platform/inputs";

export const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;
export const AVAILABILITY_LIMITS = { crews: 99, exceptions: 60 } as const;

export interface AvailabilityException {
  from: string;
  to: string;
  /** People there on these days; 0 for a holiday. */
  crews: number;
}

export interface Availability {
  /** People for each weekday, Monday first. */
  week: number[];
  exceptions: AvailabilityException[];
  /** Companies it works with may see frei/teilweise/voll. */
  isShared: boolean;
}

export const NO_AVAILABILITY: Availability = {
  week: [0, 0, 0, 0, 0, 0, 0],
  exceptions: [],
  isShared: false,
};

const isCount = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= AVAILABILITY_LIMITS.crews;

/** As stored or sent; a sentence if something is wrong. */
export function parseAvailability(
  body: unknown
):
  | { value: Availability }
  | { errors: { week?: string; exceptions?: string } } {
  const input = isObject(body) ? body : {};
  const errors: { week?: string; exceptions?: string } = {};
  const week = Array.isArray(input.week) ? input.week : [];
  if (week.length !== 7 || !week.every(isCount)) {
    errors.week = `Bitte für jeden Tag eine Zahl von 0 bis ${AVAILABILITY_LIMITS.crews}.`;
  }
  const list = Array.isArray(input.exceptions) ? input.exceptions : [];
  const exceptions = list.flatMap((entry): AvailabilityException[] =>
    isObject(entry) &&
    isDayKey(entry.from) &&
    isDayKey(entry.to) &&
    entry.from <= entry.to &&
    isCount(entry.crews)
      ? [{ from: entry.from, to: entry.to, crews: entry.crews }]
      : []
  );
  if (exceptions.length !== list.length) {
    errors.exceptions =
      "Bitte bei jedem Zeitraum beide Tage und eine Zahl eintragen.";
  } else if (exceptions.length > AVAILABILITY_LIMITS.exceptions) {
    errors.exceptions = `Bitte höchstens ${AVAILABILITY_LIMITS.exceptions} Zeiträume.`;
  }
  if (Object.keys(errors).length) return { errors };
  exceptions.sort((a, b) => a.from.localeCompare(b.from));
  return { value: { week, exceptions, isShared: input.isShared === true } };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);
export const nextDay = (day: string, days = 1): string =>
  dayOf(at(day) + days * DAY_MS);
/** 0 is Monday. */
export const weekdayOf = (day: string): number =>
  (new Date(at(day)).getUTCDay() + 6) % 7;

/** Every day from the first to the last, at most `max`. */
export function daysBetween(from: string, to: string, max = 366): string[] {
  const days: string[] = [];
  for (let day = from; day <= to && days.length < max; day = nextDay(day)) {
    days.push(day);
  }
  return days;
}

/** Something that takes people on some days. */
export interface Busy {
  from: string;
  to: string;
  people: number;
}

/** People there on this day. The last exception that fits counts. */
export function crewsOn(
  { week, exceptions }: Availability,
  day: string
): number {
  const other = exceptions.filter(({ from, to }) => from <= day && day <= to);
  return other.at(-1)?.crews ?? week[weekdayOf(day)] ?? 0;
}

export const DAY_STATES = {
  free: "frei",
  partly: "teilweise",
  full: "voll",
} as const;
export type DayState = keyof typeof DAY_STATES;

/** Nobody there counts as „voll“: outside nobody learns why. */
export function dayState(
  availability: Availability,
  busy: readonly Busy[],
  day: string
): DayState {
  const crews = crewsOn(availability, day);
  const taken = busy
    .filter(({ from, to }) => from <= day && day <= to)
    .reduce((sum, { people }) => sum + Math.max(1, people), 0);
  if (crews <= taken) return "full";
  return taken ? "partly" : "free";
}
