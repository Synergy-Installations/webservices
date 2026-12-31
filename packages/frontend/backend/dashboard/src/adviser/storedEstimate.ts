/**
 * The estimate as it is kept with an Anfrage: the guide values can change
 * later, but what the visitor was told stays readable. Pure.
 */
import { isDayKey, isObject, readNumber } from "../platform/inputs";
import { hasProvenance } from "../platform/provenance";
import type {
  AdviserEstimate,
  Measure,
  TogetherReason,
  Verdict,
} from "./result";
import type { Basis, Figure, FigureUnit, Range } from "./values";

export interface StoredEstimate {
  /** Day it was made, "YYYY-MM-DD". */
  day: string;
  result: AdviserEstimate;
}

const REASONS: Record<TogetherReason, true> = {
  business: true,
  apartments: true,
  monument: true,
  damage: true,
  size: true,
};
const VERDICTS: Record<Verdict, true> = {
  good: true,
  open: true,
  unlikely: true,
};
const UNITS: Record<FigureUnit, true> = {
  kwh: true,
  kw: true,
  euro: true,
  percent: true,
  storageKwh: true,
};
const isIn = <K extends string>(
  value: unknown,
  known: Record<K, true>
): value is K => typeof value === "string" && value in known;

/** The name of a text, never the text itself. */
const isKey = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z][\w.-]{0,59}$/.test(value);

/** Every entry has to be right; more than this never is. */
function listOf<T extends object>(
  value: unknown,
  read: (entry: unknown) => T | null
): T[] | null {
  if (!Array.isArray(value) || value.length > 30) return null;
  const entries = value.flatMap((entry) => read(entry) ?? []);
  return entries.length === value.length ? entries : null;
}

function readRange(value: unknown): Range | null {
  const from = readNumber(isObject(value) ? value.from : null);
  const to = readNumber(isObject(value) ? value.to : null);
  return from === null || to === null || from > to ? null : { from, to };
}

function readBasis(value: unknown): Basis | null {
  if (!isObject(value) || !isKey(value.key) || !hasProvenance(value)) {
    return null;
  }
  const { source, assumed, asOf, url } = value;
  const values = Object.entries(isObject(value.values) ? value.values : {});
  return {
    key: value.key,
    source,
    assumed,
    asOf,
    ...(values.length && {
      values: Object.fromEntries(
        values.flatMap(([key, entry]) =>
          isKey(key) && typeof entry === "number" ? [[key, entry]] : []
        )
      ),
    }),
    ...(typeof url === "string" && url.startsWith("https://") && { url }),
  };
}

function readFigure(value: unknown): Figure | null {
  if (!isObject(value) || !isKey(value.key)) return null;
  const range = readRange(value.range);
  const bases = listOf(value.bases, readBasis);
  return range && bases && isIn(value.unit, UNITS)
    ? { key: value.key, range, unit: value.unit, bases }
    : null;
}

function readMeasure(value: unknown): Measure | null {
  if (!isObject(value) || !isKey(value.key)) return null;
  return {
    key: value.key as Measure["key"],
    saving: readRange(value.saving),
  };
}

/** Null if it is missing (an older Anfrage) or not what we stored. */
export function parseStoredEstimate(input: unknown): StoredEstimate | null {
  if (!isObject(input) || !isDayKey(input.day)) return null;
  const { day, result } = input;
  if (!isObject(result)) return null;
  if (isIn(result.reason, REASONS)) {
    return { day, result: { reason: result.reason } };
  }
  const figures = listOf(result.figures, readFigure);
  const measures = listOf(result.measures, readMeasure);
  const hints = listOf(result.hints, (hint) =>
    isObject(hint) && isKey(hint.key) ? { key: hint.key } : null
  );
  const bases = listOf(result.bases, readBasis);
  if (!isIn(result.verdict, VERDICTS)) return null;
  if (!figures || !measures || !hints || !bases) return null;
  return {
    day,
    result: { verdict: result.verdict, figures, measures, hints, bases },
  };
}
