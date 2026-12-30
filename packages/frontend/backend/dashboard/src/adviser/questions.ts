/**
 * The questions of the Berater and the answers of a visitor — pure, no
 * database. Only questions that change the result are asked, one per step,
 * with at most three options and always „Weiß ich nicht“.
 */
import { isObject } from "../platform/inputs";
import {
  ADVISER_BUILDINGS,
  ADVISER_TOPICS,
  type AdviserBuilding,
  type AdviserProduct,
  type AdviserTopic,
  isAdviserProduct,
} from "./topics";

/** The answer „Weiß ich nicht“: we go on with an assumption and say so. */
export const UNSURE = "unsure";

interface NumberQuestion {
  kind: "number";
  min: number;
  max: number;
  digits?: number;
  /** Years are written without a separator. */
  plain?: true;
}
interface ChoiceQuestion {
  kind: "choice";
  options: readonly string[];
}
/** Any number of the options; an empty list means „nichts davon“. */
interface SeveralQuestion {
  kind: "several";
  options: readonly string[];
}
export type AdviserQuestion = NumberQuestion | ChoiceQuestion | SeveralQuestion;

export const QUESTIONS = {
  special: { kind: "choice", options: ["none", "monument", "damage"] },
  constructionYear: { kind: "number", min: 1700, max: 2035, plain: true },
  livingArea: { kind: "number", min: 20, max: 1000 },
  heating: { kind: "choice", options: ["gas", "oil", "other"] },
  otherHeating: { kind: "choice", options: ["wood", "electric", "district"] },
  /** kWh, litres of oil or kilograms of pellets, see fuelUnit. */
  fuelUse: { kind: "number", min: 100, max: 200000 },
  insulation: { kind: "choice", options: ["none", "partly", "full"] },
  emission: { kind: "choice", options: ["floor", "radiators"] },
  pvKwp: { kind: "number", min: 0.5, max: 1000, digits: 1 },
  pvAge: { kind: "choice", options: ["new", "middle", "old"] },
  powerUse: { kind: "number", min: 200, max: 200000 },
  daytime: { kind: "choice", options: ["home", "mixed", "away"] },
  goal: { kind: "choice", options: ["costs", "comfort", "heating"] },
  done: { kind: "several", options: ["roof", "walls", "windows"] },
  shiftable: { kind: "choice", options: ["big", "appliances", "little"] },
  smartMeter: { kind: "choice", options: ["yes", "no"] },
} as const satisfies Record<string, AdviserQuestion>;

export type QuestionKey = keyof typeof QUESTIONS;
export const QUESTION_KEYS = Object.keys(QUESTIONS) as QuestionKey[];

/** The same list without the exact options, for code that treats all alike. */
export const questionOf = (key: QuestionKey): AdviserQuestion => QUESTIONS[key];

export type AdviserAnswer = number | string | string[];
export type AdviserAnswers = Partial<Record<QuestionKey, AdviserAnswer>>;

export interface AdviserCase {
  version: 1;
  topic: AdviserTopic;
  building: AdviserBuilding;
  product: AdviserProduct;
  answers: AdviserAnswers;
}

/** The answer if it fits the question, else null. */
export function parseAnswer(
  key: QuestionKey,
  value: unknown
): AdviserAnswer | null {
  if (value === UNSURE) return UNSURE;
  const question = questionOf(key);
  switch (question.kind) {
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) return null;
      const rounded = Number(value.toFixed(question.digits ?? 0));
      return rounded >= question.min && rounded <= question.max
        ? rounded
        : null;
    }
    case "choice":
      return typeof value === "string" && question.options.includes(value)
        ? value
        : null;
    case "several":
      return Array.isArray(value) &&
        value.every((entry) => question.options.includes(entry))
        ? question.options.filter((option) => value.includes(option))
        : null;
  }
}

/** The number the visitor gave; null for „Weiß ich nicht“ or no answer. */
export const numberIn = (
  answers: AdviserAnswers,
  key: QuestionKey
): number | null => {
  const value = answers[key];
  return typeof value === "number" ? value : null;
};

/** The chosen option; null for „Weiß ich nicht“ or no answer. */
export const choiceIn = <K extends QuestionKey>(
  answers: AdviserAnswers,
  key: K
):
  | ((typeof QUESTIONS)[K] extends { options: readonly (infer O)[] }
      ? O
      : never)
  | null => {
  const value = answers[key];
  return (typeof value === "string" && value !== UNSURE ? value : null) as any;
};

export const FUELS = ["gas", "oil", "wood", "electric", "district"] as const;
export type Fuel = (typeof FUELS)[number];

/** What the house is heated with today; null if the visitor does not know. */
export function fuelOf(answers: AdviserAnswers): Fuel | null {
  const heating = choiceIn(answers, "heating");
  return heating === "other" ? choiceIn(answers, "otherHeating") : heating;
}

export type FuelUnit = "kwh" | "litres" | "kg";
export const fuelUnit = (fuel: Fuel | null): FuelUnit =>
  fuel === "oil" ? "litres" : fuel === "wood" ? "kg" : "kwh";

/** Outside of what guide values can say: people look at it instead. */
export const isSpecial = (answers: AdviserAnswers): boolean =>
  ["monument", "damage"].includes(choiceIn(answers, "special") ?? "");

/**
 * The questions of this case in their order. Later ones depend on the
 * answers before: who knows the yearly use is not asked how well the house
 * is insulated, and a listed building needs no further numbers at all.
 */
export function questionsFor(
  product: AdviserProduct,
  building: AdviserBuilding,
  answers: AdviserAnswers
): QuestionKey[] {
  if (building === "business") return [];
  switch (product) {
    case "heat-pump": {
      if (building === "apartments") return [];
      if (isSpecial(answers)) return ["special"];
      const fuel = fuelOf(answers);
      const knowsUse = numberIn(answers, "fuelUse") !== null;
      return [
        "special",
        "constructionYear",
        "livingArea",
        "heating",
        ...(choiceIn(answers, "heating") === "other"
          ? (["otherHeating"] as const)
          : []),
        ...(fuel ? (["fuelUse"] as const) : []),
        ...(fuel && knowsUse ? [] : (["insulation"] as const)),
        "emission",
      ];
    }
    case "storage":
      return ["pvKwp", "pvAge", "powerUse", "daytime"];
    case "renovation":
      return isSpecial(answers)
        ? ["special"]
        : ["special", "constructionYear", "goal", "done"];
    case "tariff":
      return ["powerUse", "shiftable", "smartMeter"];
  }
}

/** The first question without an answer; null once all are answered. */
export const nextQuestion = (
  product: AdviserProduct,
  building: AdviserBuilding,
  answers: AdviserAnswers
): QuestionKey | null =>
  questionsFor(product, building, answers).find(
    (key) => answers[key] === undefined
  ) ?? null;

/** Only valid answers to questions that exist. */
export function parseAnswers(input: unknown): AdviserAnswers {
  const raw = isObject(input) ? input : {};
  const answers: AdviserAnswers = {};
  for (const key of QUESTION_KEYS) {
    const answer = parseAnswer(key, raw[key]);
    if (answer !== null) answers[key] = answer;
  }
  return answers;
}

/**
 * A finished case from outside (browser, database), or null. Answers to
 * questions that no longer belong to it are left out.
 */
export function parseAdviserCase(input: unknown): AdviserCase | null {
  if (!isObject(input) || input.version !== 1) return null;
  const topic = ADVISER_TOPICS.find((entry) => entry === input.topic);
  const building = ADVISER_BUILDINGS.find((entry) => entry === input.building);
  const { product } = input;
  if (!topic || !building || !isAdviserProduct(product)) return null;
  const all = parseAnswers(input.answers);
  if (nextQuestion(product, building, all)) return null;
  const answers = Object.fromEntries(
    questionsFor(product, building, all).map((key) => [key, all[key]])
  ) as AdviserAnswers;
  return { version: 1, topic, building, product, answers };
}
