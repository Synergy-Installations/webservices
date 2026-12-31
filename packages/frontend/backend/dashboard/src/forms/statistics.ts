/**
 * How many people opened, began and sent a questionnaire, and on which page
 * the others stopped. Only numbers per day: no cookies, no addresses, nothing
 * that belongs to a person. Pure.
 */
import { isObject } from "../platform/inputs";
import { isKey } from "./keys";

/** What the browser reports, each at most once per visit. */
export const COUNTED = ["opened", "started", "shown", "done"] as const;
export type Counted = (typeof COUNTED)[number];

export interface CountReport {
  what: Counted;
  /** For „shown“ and „done“. */
  page: string;
}

export interface DayNumbers {
  opened: number;
  started: number;
  submitted: number;
  /** By page: how many saw it, how many went on from it. */
  shown: Record<string, number>;
  done: Record<string, number>;
}

/** Only pages of this questionnaire, or somebody could fill the database. */
export function readReport(
  value: unknown,
  pages: ReadonlySet<string>
): CountReport | null {
  if (!isObject(value) || !COUNTED.includes(value.what as Counted)) return null;
  const what = value.what as Counted;
  if (what === "opened" || what === "started") return { what, page: "" };
  return isKey(value.page) && pages.has(value.page)
    ? { what, page: value.page }
    : null;
}

export interface FormNumbers {
  opened: number;
  started: number;
  submitted: number;
  /** Submitted of those who began, in whole per cent; null without any. */
  share: number | null;
  /** In the order of the pages: who stopped there. */
  stopped: { page: string; shown: number; stopped: number }[];
}

const count = (value: unknown): number =>
  typeof value === "number" && value > 0 ? Math.round(value) : 0;
const countIn = (value: unknown, key: string): number =>
  count(
    value instanceof Map ? value.get(key) : isObject(value) ? value[key] : 0
  );

export function sumNumbers(
  days: readonly unknown[],
  pages: readonly string[]
): FormNumbers {
  const all = days.filter(isObject);
  const sum = (key: keyof DayNumbers) =>
    all.reduce((total, day) => total + count(day[key]), 0);
  const started = sum("started");
  const submitted = sum("submitted");
  return {
    opened: sum("opened"),
    started,
    submitted,
    share: started
      ? Math.min(100, Math.round((submitted / started) * 100))
      : null,
    stopped: pages.map((page) => {
      const shown = all.reduce(
        (total, day) => total + countIn(day.shown, page),
        0
      );
      const done = all.reduce(
        (total, day) => total + countIn(day.done, page),
        0
      );
      return { page, shown, stopped: Math.max(0, shown - done) };
    }),
  };
}

export const NUMBER_PERIODS = [7, 30, 90, 365] as const;

export const numberPeriod = (value: unknown): number =>
  NUMBER_PERIODS.find((days) => String(days) === String(value)) ?? 30;
