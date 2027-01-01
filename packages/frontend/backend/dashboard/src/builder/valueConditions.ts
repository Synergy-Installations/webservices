/**
 * Questions about a value somebody filled in: „ist“, „mindestens“, „ist
 * leer“ … For rules (rules.ts) and for the Vorlagen (templates/). Pure.
 */
import { isObject, readNumber, readText } from "../platform/inputs";

export const VALUE_OPS = [
  "is",
  "isNot",
  "filled",
  "empty",
  "min",
  "max",
] as const;
export type ValueOp = (typeof VALUE_OPS)[number];
export type PlainValue = string | number | boolean | null;

export interface ValueTest {
  op: ValueOp;
  /** As the field stores it; for „mehrere aus einer Liste“ one of them. */
  value: PlainValue;
}

/** Without a value to compare with. */
export const asksNothing = (op: ValueOp): boolean =>
  op === "filled" || op === "empty";

export const readPlainValue = (value: unknown): PlainValue =>
  typeof value === "string"
    ? value.trim().slice(0, 300)
    : typeof value === "number" && Number.isFinite(value)
      ? value
      : typeof value === "boolean"
        ? value
        : null;

export const readValueOp = (value: unknown): ValueOp =>
  VALUE_OPS.includes(value as ValueOp) ? (value as ValueOp) : "is";

export const isCompleteTest = ({ op, value }: ValueTest): boolean =>
  asksNothing(op) || (value !== null && value !== "");

export const sameWords = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export function valueApplies(
  { op, value }: ValueTest,
  stored: unknown
): boolean {
  const isEmpty =
    stored === undefined ||
    stored === null ||
    stored === "" ||
    (Array.isArray(stored) && !stored.length);
  switch (op) {
    case "filled":
      return !isEmpty;
    case "empty":
      return isEmpty;
    case "min":
    case "max": {
      const limit = readNumber(value);
      // Days („2027-03-01“) compare as text.
      const pair: [unknown, unknown] =
        typeof stored === "number" ? [stored, limit] : [stored, value];
      if (isEmpty || pair[1] === null || typeof pair[0] !== typeof pair[1]) {
        return false;
      }
      return op === "min"
        ? (pair[0] as number) >= (pair[1] as number)
        : (pair[0] as number) <= (pair[1] as number);
    }
    default: {
      const is = Array.isArray(stored)
        ? stored.includes(value)
        : typeof stored === "number"
          ? stored === readNumber(value)
          : typeof stored === "string" && typeof value === "string"
            ? sameWords(stored, value)
            : stored === value;
      return op === "is" ? is : !is;
    }
  }
}

// --- By key --------------------------------------------------------------

/** Where a value comes from. */
export const VALUE_SOURCES = {
  field: "Eigenes Feld",
  answer: "Antwort im Fragebogen",
  /** The project has this service; the key is always „service“. */
  service: "Leistung des Projekts",
} as const;
export type ValueSource = keyof typeof VALUE_SOURCES;

/** What is known of a project, by the id of the field or the question. */
export type ProjectValues = Partial<
  Record<ValueSource, Readonly<Record<string, unknown>>>
>;

export interface ValueCondition extends ValueTest {
  from: ValueSource;
  key: string;
  /** „„Dach“ ist Flachdach“, as it was when somebody chose it. */
  words: string;
}

/** Null: no such condition, or one that is not finished. */
export function readValueCondition(value: unknown): ValueCondition | null {
  if (!isObject(value)) return null;
  const { from } = value;
  if (from !== "field" && from !== "answer" && from !== "service") return null;
  const condition: ValueCondition = {
    from,
    key: readText(value.key).slice(0, 80),
    op: readValueOp(value.op),
    value: readPlainValue(value.value),
    words: readText(value.words).slice(0, 300),
  };
  if (asksNothing(condition.op)) condition.value = null;
  return condition.key && isCompleteTest(condition) ? condition : null;
}

export const conditionHolds = (
  condition: ValueCondition,
  values: ProjectValues | undefined
): boolean =>
  valueApplies(condition, values?.[condition.from]?.[condition.key]);
