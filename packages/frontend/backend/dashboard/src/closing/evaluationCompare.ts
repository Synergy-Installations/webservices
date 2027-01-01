/** „Auswertung“: the same numbers in another time next to it — pure. */
import {
  amountText,
  daysBetween,
  type EvaluationRange,
  type EvaluationRow,
  type EvaluationSection,
  evaluationRow,
  plusDays,
} from "./evaluationRows";

export const EVALUATION_COMPARISONS = {
  none: "Kein Vergleich",
  before: "Zeitraum davor",
  year: "Ein Jahr davor",
} as const;
export type EvaluationComparison = keyof typeof EVALUATION_COMPARISONS;

export const isComparison = (value: unknown): value is EvaluationComparison =>
  typeof value === "string" &&
  Object.keys(EVALUATION_COMPARISONS).includes(value);

/** The 29th of February has no day a year before: the 28th. */
const yearBefore = (day: string): string => {
  const date = `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`;
  return date.endsWith("-02-29") ? `${date.slice(0, 8)}28` : date;
};

const isFirst = (day: string): boolean => day.endsWith("-01");
const monthOf = (day: string): number =>
  Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;
const monthsIn = ({ from, to }: EvaluationRange): number =>
  monthOf(to) - monthOf(from) + 1;
/** For the first of a month. */
function monthsBefore(day: string, months: number): string {
  const month = monthOf(day) - months;
  return `${Math.floor(month / 12)}-${String((month % 12) + 1).padStart(2, "0")}-01`;
}

/** Null: nothing to compare with. */
export function comparedRange(
  { from, to }: EvaluationRange,
  comparison: EvaluationComparison
): EvaluationRange | null {
  switch (comparison) {
    case "none":
      return null;
    case "before": {
      const last = plusDays(from, -1);
      // Whole months are compared with whole months, else as many days.
      return isFirst(from) && isFirst(plusDays(to, 1))
        ? { from: monthsBefore(from, monthsIn({ from, to })), to: last }
        : { from: plusDays(from, -daysBetween(from, to) - 1), to: last };
    }
    case "year":
      return { from: yearBefore(from), to: yearBefore(to) };
  }
}

const signed = (value: number, unit: string): string =>
  value === 0
    ? "gleich"
    : `${value > 0 ? "+" : "−"}${Math.abs(value).toLocaleString("de-AT", {
        maximumFractionDigits: 1,
      })} ${unit}`;

/** „+12 %“; "" where that says nothing. Percent are compared in points. */
export function changeText(
  { amount, unit }: Pick<EvaluationRow, "amount" | "unit">,
  before: number | null
): string {
  if (amount === null || before === null) return "";
  if (unit === "percent") {
    const points = Math.round(amount) - Math.round(before);
    return signed(points, Math.abs(points) === 1 ? "Punkt" : "Punkte");
  }
  if (unit === "days") {
    const days = Math.round((amount - before) * 10) / 10;
    return signed(days, Math.abs(days) === 1 ? "Tag" : "Tage");
  }
  if (before <= 0) return amount === before ? "gleich" : "";
  return signed(Math.round(((amount - before) / before) * 100), "%");
}

/** Without a row in that time: nothing was counted there. */
const nothing = ({ unit }: Pick<EvaluationRow, "unit">): number | null =>
  unit === "percent" || unit === "days" ? null : 0;

export function compareSections(
  sections: readonly EvaluationSection[],
  others: readonly EvaluationSection[]
): EvaluationSection[] {
  return sections.map((section) => {
    // As of today: there is no other time to look at.
    if (section.key === "steps") return section;
    const rows = others.find((other) => other.key === section.key)?.rows ?? [];
    const own = new Set(section.rows.map(({ key }) => key));
    // What was there then and is not any more belongs into the list, too.
    const gone = rows
      .filter(({ key }) => !own.has(key))
      .map((row) =>
        evaluationRow({
          ...row,
          amount: nothing(row),
          detail: "nichts in diesem Zeitraum",
          share: 0,
          items: [],
        })
      );
    return {
      ...section,
      rows: [...section.rows, ...gone].map((row) => {
        // As of today as well.
        if (section.key === "jobs" && row.key === "open") return row;
        const other = rows.find(({ key }) => key === row.key);
        const amount = other ? other.amount : nothing(row);
        return {
          ...row,
          before: {
            amount,
            value: amountText(amount, row.unit, row.measure),
            change: changeText(row, amount),
          },
        };
      }),
    };
  });
}
