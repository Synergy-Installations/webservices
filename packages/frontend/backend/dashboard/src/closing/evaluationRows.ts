/** What the questions of „Auswertung“ are made of — pure. */
import { formatCents } from "../platform/money";

export interface EvaluationRange {
  /** Both included, "YYYY-MM-DD". */
  from: string;
  to: string;
}

/** An Anfrage behind a number. */
export interface EvaluationItem {
  submitId: string;
  title: string;
  detail: string;
  /** Its part of the number, in the unit of the row; null: it only counts. */
  amount: number | null;
  /** Where it opens, if it is no Anfrage. */
  href?: string;
}

export type EvaluationUnit =
  | "count"
  | "percent"
  | "days"
  | "hours"
  | "cents"
  /** In the unit of a „Leistung“, see `measure`. */
  | "measure";

export interface EvaluationRow {
  key: string;
  label: string;
  /** null: there is nothing to say. */
  amount: number | null;
  unit: EvaluationUnit;
  /** „kWp“, „Stück“: only for „measure“. */
  measure?: string;
  /** The amount in words. */
  value: string;
  detail: string;
  /** Length of the bar, 0–1. */
  share: number;
  items: EvaluationItem[];
  /** The same number in the time it is compared with. */
  before?: { amount: number | null; value: string; change: string };
}

export interface EvaluationSection {
  key:
    | "steps"
    | "revenue"
    | "jobs"
    | "quota"
    | "sources"
    | "duration"
    | "stepDays"
    | "teams"
    | "hours"
    | "serviceCount"
    | "serviceRevenue"
    | "serviceQuota"
    | "serviceDuration"
    | "serviceSize";
  title: string;
  /** „So gezählt“ */
  counted: string;
  rows: EvaluationRow[];
}

const DAY_MS = 86_400_000;
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
export const plusDays = (day: string, days: number): string =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

export const isIn = (
  day: string | null,
  { from, to }: EvaluationRange
): boolean => !!day && day >= from && day <= to;

export const median = (values: readonly number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

export const share = (part: number, whole: number): number =>
  whole > 0 ? Math.min(Math.max(part / whole, 0), 1) : 0;
/** In percent; null if there is nothing to divide by. */
export const percentOf = (part: number, whole: number): number | null =>
  whole ? (part / whole) * 100 : null;

const number = (value: number): string =>
  value.toLocaleString("de-AT", { maximumFractionDigits: 1 });
export const dayWords = (days: number): string =>
  days === 1 ? "1 Tag" : `${number(days)} Tage`;
/** „in 3 Tagen“ */
export const inDays = (days: number): string =>
  days === 1 ? "1 Tag" : `${number(days)} Tagen`;
export const hourWords = (hours: number): string =>
  hours === 1 ? "1 Stunde" : `${number(hours)} Stunden`;

export function amountText(
  amount: number | null,
  unit: EvaluationUnit,
  measure = ""
) {
  if (amount === null) return "–";
  switch (unit) {
    case "count":
      return String(amount);
    case "percent":
      return `${Math.round(amount)} %`;
    case "days":
      return dayWords(amount);
    case "hours":
      return hourWords(amount);
    case "cents":
      return formatCents(amount);
    case "measure":
      return `${number(amount)} ${measure}`.trim();
  }
}

export const evaluationRow = (
  row: Omit<EvaluationRow, "value" | "before">
): EvaluationRow => ({
  ...row,
  value: amountText(row.amount, row.unit, row.measure),
});

export const evaluationItem = (
  project: { submitId: string; title: string },
  detail: string,
  amount: number | null = null
): EvaluationItem => ({
  submitId: project.submitId,
  title: project.title,
  detail,
  amount,
});
