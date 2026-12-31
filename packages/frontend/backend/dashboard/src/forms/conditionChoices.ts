/** What one can ask about the answer to a question, in words. Pure. */
import {
  asksNothing,
  type PlainValue,
  type ValueOp,
  type ValueTest,
} from "../builder/valueConditions";
import { formatDay } from "../platform/inputs";
import type { FormQuestion } from "./definition";
import type { QuestionKind } from "./kinds";
import { asWritten, type Translate } from "../language/translate";

type Choice = readonly [ValueOp, string];

const THERE: readonly Choice[] = [
  ["filled", "ist ausgefüllt"],
  ["empty", "ist leer"],
];
const IS: readonly Choice[] = [
  ["is", "ist"],
  ["isNot", "ist nicht"],
];

/** The first one is what a new condition starts with. */
export function testsFor({
  kind,
  several,
}: Pick<FormQuestion, "kind" | "several">): readonly Choice[] {
  switch (kind) {
    case "choice":
    case "multiple":
    case "cards":
      return several
        ? [["is", "enthält"], ["isNot", "enthält nicht"], ...THERE]
        : [...IS, ...THERE];
    case "yesNo":
      return [["is", "ist"], ...THERE];
    case "number":
      return [
        ["min", "ist mindestens"],
        ["max", "ist höchstens"],
        ["is", "ist genau"],
        ...THERE,
      ];
    case "date":
      return [
        ["min", "ist ab"],
        ["max", "ist bis"],
        ["is", "ist genau am"],
        ...THERE,
      ];
    case "text":
      return [...THERE, ...IS];
    default:
      return THERE;
  }
}

/** A hint is no question. */
export const canBeAsked = (kind: QuestionKind): boolean => kind !== "note";

export const firstTest = (question: FormQuestion): ValueTest => ({
  op: testsFor(question)[0][0],
  value: null,
});

/** How the value of a test is called: „Flachdach“, „10 kWp“, „Ja“. */
export function valueName(
  question: FormQuestion | undefined,
  value: PlainValue,
  t: Translate = asWritten
): string {
  if (value === null || value === "") return "…";
  if (typeof value === "boolean") return t(value ? "Ja" : "Nein");
  const option = question?.options.find(({ key }) => key === value);
  if (option) return option.label.trim() || "…";
  if (question?.kind === "date" && typeof value === "string") {
    return formatDay(value);
  }
  const text =
    typeof value === "number" ? String(value).replace(".", ",") : value;
  return question?.unit ? `${text} ${question.unit}` : text;
}

/** „„Dach“ enthält Flachdach“ for one test. */
export function testWords(
  question: FormQuestion,
  name: string,
  { op, value }: ValueTest
): string {
  const words = testsFor(question).find(([key]) => key === op)?.[1] ?? "ist";
  return [
    `„${name}“`,
    words,
    ...(asksNothing(op) ? [] : [valueName(question, value)]),
  ].join(" ");
}
