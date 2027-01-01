/** „Auswertung“ as a table for Excel — pure. */
import { formatDay } from "../platform/inputs";
import type {
  EvaluationRange,
  EvaluationSection,
  EvaluationUnit,
} from "./evaluationRows";
import { BOM, csvText } from "./invoiceExport";

const UNITS: Record<Exclude<EvaluationUnit, "measure">, string> = {
  count: "Anzahl",
  percent: "%",
  days: "Tage",
  hours: "Stunden",
  cents: "Euro",
};

/** A number Excel can calculate with: „1234,5“. */
const amount = (value: number | null | undefined, unit: EvaluationUnit) =>
  value === null || value === undefined
    ? ""
    : (unit === "cents" ? value / 100 : value)
        .toFixed(2)
        .replace(/\.?0+$/, "")
        .replace(".", ",");

/**
 * One line for each number and, below it, one for each Anfrage behind it, so
 * that a filter on „Anfrage“ gives the one or the other.
 */
export function evaluationCsv(
  sections: readonly EvaluationSection[],
  range: EvaluationRange,
  compared: EvaluationRange | null
): string {
  const words = ({ from, to }: EvaluationRange) =>
    `${formatDay(from)} bis ${formatDay(to)}`;
  const head = [
    "Frage",
    "Zeile",
    "Anfrage",
    `Wert ${words(range)}`,
    "Einheit",
    ...(compared ? [`Wert ${words(compared)}`] : []),
    "Dazu",
  ];
  const lines = sections.flatMap((section) =>
    section.rows.flatMap((row) => {
      const line = (
        title: string,
        value: number | null | undefined,
        before: number | null | undefined,
        detail: string
      ) => [
        csvText(section.title),
        csvText(row.label),
        csvText(title),
        amount(value, row.unit),
        value === null || value === undefined
          ? ""
          : row.unit === "measure"
            ? csvText(row.measure ?? "")
            : UNITS[row.unit],
        ...(compared ? [amount(before, row.unit)] : []),
        csvText(detail),
      ];
      return [
        line("", row.amount, row.before?.amount, row.detail),
        ...row.items.map((item) =>
          line(item.title, item.amount, null, item.detail)
        ),
      ];
    })
  );
  return `${BOM}${[head, ...lines].map((line) => line.join(";")).join("\r\n")}\r\n`;
}
