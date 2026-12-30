/**
 * What the Berater calculates with after „Weiß ich nicht“. One place for the
 * calculation and for the list „Das haben wir verstanden“, so that no
 * assumption stays hidden. Pure.
 */
import { DEFAULT_LIVING_AREA, DEFAULT_YEAR } from "./heatPumpValues";
import {
  type AdviserAnswer,
  type AdviserAnswers,
  choiceIn,
  numberIn,
  type QuestionKey,
} from "./questions";
import { DEFAULT_KWP, DEFAULT_POWER_USE } from "./storageValues";
import type { AdviserBuilding } from "./topics";

const ASSUMED: Partial<Record<QuestionKey, AdviserAnswer>> = {
  special: "none",
  constructionYear: DEFAULT_YEAR,
  emission: "radiators",
  pvKwp: DEFAULT_KWP,
  pvAge: "middle",
  powerUse: DEFAULT_POWER_USE,
  daytime: "mixed",
  goal: "costs",
  done: [],
  shiftable: "appliances",
};

/**
 * The assumed answer; null if we calculate without this answer (the messages
 * under `without.<key>` say what that means).
 */
export function assumedAnswer(
  key: QuestionKey,
  building: AdviserBuilding
): AdviserAnswer | null {
  if (key === "livingArea") {
    return building === "business" ? null : DEFAULT_LIVING_AREA[building];
  }
  return ASSUMED[key] ?? null;
}

/** The typed number or the assumed one. */
export const numberOr = (
  answers: AdviserAnswers,
  key: "constructionYear" | "livingArea" | "pvKwp" | "powerUse",
  building: AdviserBuilding
): number => numberIn(answers, key) ?? (assumedAnswer(key, building) as number);

/** The chosen option or the assumed one. */
export const choiceOr = <
  K extends "emission" | "pvAge" | "daytime" | "goal" | "shiftable",
>(
  answers: AdviserAnswers,
  key: K
) =>
  (choiceIn(answers, key) ?? ASSUMED[key]) as NonNullable<
    ReturnType<typeof choiceIn<K>>
  >;
