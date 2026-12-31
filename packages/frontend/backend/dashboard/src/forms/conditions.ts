/**
 * „Zeigen, wenn …“ and „weiter zu Seite …, wenn …“ in an own questionnaire:
 * questions about answers, joined by „alle“ or „eine davon“, also nested.
 * Pure, for the browser and the server.
 */
import {
  asksNothing,
  isCompleteTest,
  type PlainValue,
  readPlainValue,
  readValueOp,
  valueApplies,
  type ValueOp,
  type ValueTest,
} from "../builder/valueConditions";
import { isObject } from "../platform/inputs";
import { isKey } from "./keys";
import { asWritten, type Translate } from "../language/translate";

export interface AnswerTest extends ValueTest {
  /** The key of the question. */
  question: string;
}
export interface ConditionGroup {
  join: "all" | "any";
  of: FormCondition[];
}
export type FormCondition = AnswerTest | ConditionGroup;

/** Groups in groups; more nobody can read. */
export const MAX_CONDITION_DEPTH = 3;
const MAX_PARTS = 12;

export const isGroup = (
  condition: FormCondition
): condition is ConditionGroup => "of" in condition;

/** Answers as a condition compares them, by the key of the question. */
export type PlainAnswers = Readonly<Record<string, PlainValue | string[]>>;

/** Null: none, or nothing of it can be read. Unfinished tests stay. */
export function readCondition(value: unknown, depth = 1): FormCondition | null {
  if (!isObject(value)) return null;
  if (Array.isArray(value.of)) {
    if (depth > MAX_CONDITION_DEPTH) return null;
    const of = value.of
      .slice(0, MAX_PARTS)
      .map((part) => readCondition(part, depth + 1))
      .filter((part): part is FormCondition => part !== null);
    return of.length
      ? { join: value.join === "any" ? "any" : "all", of }
      : null;
  }
  if (!isKey(value.question)) return null;
  const op = readValueOp(value.op);
  return {
    question: value.question,
    op,
    value: asksNothing(op) ? null : readPlainValue(value.value),
  };
}

/** Without a condition always. */
export function conditionApplies(
  condition: FormCondition | null,
  answers: PlainAnswers
): boolean {
  if (!condition) return true;
  if (!isGroup(condition)) {
    return valueApplies(condition, answers[condition.question]);
  }
  const applies = (part: FormCondition) => conditionApplies(part, answers);
  return condition.join === "any"
    ? condition.of.some(applies)
    : condition.of.every(applies);
}

/** Every single test in it. */
export const testsIn = (condition: FormCondition | null): AnswerTest[] =>
  !condition
    ? []
    : isGroup(condition)
      ? condition.of.flatMap(testsIn)
      : [condition];

/** Somebody still has to choose what it compares with. */
export const isUnfinished = (condition: FormCondition | null): boolean =>
  testsIn(condition).some((test) => !isCompleteTest(test));

const OP_WORDS: Record<ValueOp, string> = {
  is: "ist",
  isNot: "ist nicht",
  filled: "ist ausgefüllt",
  empty: "ist leer",
  min: "ist mindestens",
  max: "ist höchstens",
};

/** „„Dach“ ist Flachdach und „Leistung“ ist mindestens 10“ */
export function conditionWords(
  condition: FormCondition,
  names: {
    question: (key: string) => string;
    value: (key: string, value: PlainValue) => string;
  },
  t: Translate = asWritten
): string {
  if (!isGroup(condition)) {
    const { question, op, value } = condition;
    return [
      `„${names.question(question)}“`,
      t(OP_WORDS[op]),
      ...(asksNothing(op) ? [] : [names.value(question, value)]),
    ].join(" ");
  }
  const parts = condition.of.map((part) =>
    isGroup(part) && condition.of.length > 1
      ? `(${conditionWords(part, names, t)})`
      : conditionWords(part, names, t)
  );
  return parts.join(` ${t(condition.join === "any" ? "oder" : "und")} `);
}

/** Without tests about these questions; null if nothing is left. */
export function withoutQuestions(
  condition: FormCondition | null,
  gone: (question: string) => boolean
): FormCondition | null {
  if (!condition) return null;
  if (!isGroup(condition)) return gone(condition.question) ? null : condition;
  const of = condition.of
    .map((part) => withoutQuestions(part, gone))
    .filter((part): part is FormCondition => part !== null);
  return of.length ? { ...condition, of } : null;
}
