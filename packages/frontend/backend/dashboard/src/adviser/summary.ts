/**
 * The case and its estimate in words: the same lines for the visitor, the
 * office and the e-mails. The texts come from `LandingPage.Adviser` in the
 * messages, through the translate function of whoever asks. Pure.
 */
import { formatDay } from "../platform/inputs";
import {
  type PvFormats,
  pvFormats,
  type Translate,
} from "../pvConfigurator/summary";
import { assumedAnswer } from "./assumed";
import {
  type AdviserAnswer,
  type AdviserCase,
  type AdviserAnswers,
  fuelOf,
  fuelUnit,
  type QuestionKey,
  questionOf,
  questionsFor,
  UNSURE,
} from "./questions";
import {
  type AdviserEstimate,
  type AdviserRequest,
  estimateFor,
  type Measure,
} from "./result";
import type { Basis, Figure, FigureUnit } from "./values";

export type { Translate };

export interface AdviserFormats extends PvFormats {
  day: (day: string) => string;
}

export const adviserFormats = (locale: string): AdviserFormats => ({
  ...pvFormats(locale),
  day: (day) =>
    locale.startsWith("en")
      ? new Intl.DateTimeFormat("en-GB", {
          dateStyle: "long",
          timeZone: "UTC",
        }).format(new Date(`${day}T00:00:00Z`))
      : formatDay(day),
});

/** Unit of a typed number; none for a year. */
export function unitOf(
  key: QuestionKey,
  answers: AdviserAnswers
): string | null {
  switch (key) {
    case "livingArea":
      return "m2";
    case "pvKwp":
      return "kwp";
    case "powerUse":
      return "kwhYear";
    case "fuelUse":
      return `${fuelUnit(fuelOf(answers))}Year`;
    default:
      return null;
  }
}

function answerText(
  key: QuestionKey,
  answer: AdviserAnswer,
  answers: AdviserAnswers,
  t: Translate,
  f: AdviserFormats
): string {
  if (typeof answer === "number") {
    const question = questionOf(key);
    if (question.kind === "number" && question.plain) return String(answer);
    const unit = unitOf(key, answers);
    const value = f.number(answer, 1);
    return unit ? `${value} ${t(`units.${unit}`)}` : value;
  }
  if (Array.isArray(answer)) {
    return answer.length
      ? answer
          .map((option) => t(`questions.${key}.options.${option}`))
          .join(", ")
      : t("questions.nothing");
  }
  return t(`questions.${key}.options.${answer}`);
}

export interface UnderstoodRow {
  key: string;
  label: string;
  value: string;
  /** „Weiß ich nicht“: we go on with an assumption. */
  assumed: boolean;
}

/** „Das haben wir verstanden“: every answer, assumptions in plain sight. */
export function understoodRows(
  { product, building, answers }: AdviserCase,
  t: Translate,
  f: AdviserFormats
): UnderstoodRow[] {
  return [
    {
      key: "building",
      label: t("start.building"),
      value: t(`buildings.${building}`),
      assumed: false,
    },
    ...questionsFor(product, building, answers).map((key) => {
      const label = t(`questions.${key}.short`);
      const answer = answers[key];
      if (answer !== undefined && answer !== UNSURE) {
        const value = answerText(key, answer, answers, t, f);
        return { key, label, value, assumed: false };
      }
      const assumed = assumedAnswer(key, building);
      return {
        key,
        label,
        value:
          assumed === null
            ? t(`without.${key}`)
            : t("assumedValue", {
                value: answerText(key, assumed, answers, t, f),
              }),
        assumed: true,
      };
    }),
  ];
}

const UNIT_TEXTS: Record<Exclude<FigureUnit, "euro">, string> = {
  kwh: "kwhYear",
  kw: "kw",
  percent: "percent",
  storageKwh: "kwh",
};

/** „4.400 bis 7.100 kWh im Jahr“ */
export function rangeText(
  { range, unit }: Pick<Figure, "range" | "unit">,
  t: Translate,
  f: AdviserFormats
): string {
  const write = (value: number) =>
    unit === "euro" ? f.euro(value) : f.number(value, 1);
  const text =
    range.from === range.to
      ? write(range.from)
      : t("range", { from: write(range.from), to: write(range.to) });
  return unit === "euro" ? text : `${text} ${t(`units.${UNIT_TEXTS[unit]}`)}`;
}

/** What a measure saves; "" if it is not about saving heat. */
export const savingText = (
  { saving }: Measure,
  t: Translate,
  f: AdviserFormats
): string =>
  saving
    ? t("measures.saving", {
        range: rangeText({ range: saving, unit: "percent" }, t, f),
      })
    : "";

/** What a number rests on, in one sentence. */
export const basisText = (
  { key, values }: Basis,
  t: Translate,
  f: AdviserFormats
): string =>
  t(
    `basis.${key}`,
    Object.fromEntries(
      Object.entries(values ?? {}).map(([name, value]) => [
        name,
        f.number(value, 1),
      ])
    )
  );

/** „Annahme, Stand 30.12.2026“ or „Quelle: …, Stand …“ */
export const sourceText = (
  { source, assumed, asOf }: Basis,
  t: Translate,
  f: AdviserFormats
): string =>
  assumed
    ? t("assumption", { day: f.day(asOf) })
    : t("source", { source, day: f.day(asOf) });

export interface EstimateRow {
  key: string;
  label: string;
  value: string;
}

/** The estimate in short lines, for the office and the e-mails. */
export function estimateRows(
  estimate: AdviserEstimate,
  product: AdviserCase["product"],
  t: Translate,
  f: AdviserFormats
): EstimateRow[] {
  const first = { key: "verdict", label: t("result.estimate") };
  if ("reason" in estimate) {
    return [{ ...first, value: t(`together.${estimate.reason}`) }];
  }
  return [
    { ...first, value: t(`verdict.${product}.${estimate.verdict}`) },
    ...estimate.figures.map((entry) => ({
      key: entry.key,
      label: t(`figures.${entry.key}.title`),
      value: rangeText(entry, t, f),
    })),
    ...(estimate.measures.length
      ? [
          {
            key: "measures",
            label: t("measures.title"),
            value: estimate.measures
              .map((measure, index) => {
                const saving = savingText(measure, t, f);
                const title = t(`measures.${measure.key}.title`);
                return `${index + 1}. ${title}${saving ? ` (${saving})` : ""}`;
              })
              .join("\n"),
          },
        ]
      : []),
  ];
}

/** Everything the office reads about a stored case. */
export function requestRows(
  request: AdviserRequest,
  t: Translate,
  f: AdviserFormats
): { understood: UnderstoodRow[]; estimate: EstimateRow[] } {
  return {
    understood: understoodRows(request, t, f),
    estimate: estimateRows(
      request.estimate?.result ?? estimateFor(request, request.rates),
      request.product,
      t,
      f
    ),
  };
}
