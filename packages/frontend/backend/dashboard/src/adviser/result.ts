/**
 * The estimate for a finished case: figures as ranges with their basis, or
 * „Das sehen wir uns gemeinsam an“ where guide values say nothing. Pure.
 */
import { heatPumpEstimate } from "./heatPump";
import { type AdviserPrices, parsePrices, pricesFrom } from "./prices";
import { type AdviserCase, choiceIn, parseAdviserCase } from "./questions";
import { parseStoredEstimate, type StoredEstimate } from "./storedEstimate";
import { renovationEstimate } from "./renovation";
import type { EnvelopeMeasure } from "./renovationValues";
import { storageEstimate } from "./storage";
import { tariffEstimate } from "./tariff";
import { DEFAULT_YEARLY_FEE } from "./tariffValues";
import type { Basis, Figure, Range } from "./values";
import { isObject, readNumber, todayInVienna } from "../platform/inputs";

/** Why we do not calculate: the case is outside of the guide values. */
export type TogetherReason =
  | "business"
  | "apartments"
  | "monument"
  | "damage"
  | "size";

/** Does it look worth it? "open" = depends on details we do not know. */
export type Verdict = "good" | "open" | "unlikely";

export interface Hint {
  /** `LandingPage.Adviser.hints.<key>` */
  key: string;
}

/** Part of a renovation, in the order it should be done. */
export interface Measure {
  key: EnvelopeMeasure | "heating";
  /** Percent of the heating energy; null if it is not about saving heat. */
  saving: Range | null;
}

export interface Estimate {
  verdict: Verdict;
  figures: Figure[];
  measures: Measure[];
  hints: Hint[];
  /** Where order, savings and hints come from; figures have their own. */
  bases: Basis[];
}
/** What each product returns: an estimate or why there is none. */
export type AdviserEstimate = Estimate | { reason: TogetherReason };

/** What can change over time and is set by the office. */
export interface AdviserRates {
  prices: AdviserPrices;
  /** Fixed costs of a dynamic tariff in euro a year. */
  yearlyFee: number;
}

const isFee = (value: number | null): value is number =>
  value !== null && value >= 0 && value <= 1000;

/** From the settings of the switches `adviser` and `adviserTariff`. */
export function ratesFrom(adviser: unknown, tariff: unknown): AdviserRates {
  const fee = readNumber(isObject(tariff) ? tariff.yearlyFee : null);
  return {
    prices: pricesFrom(adviser),
    yearlyFee: isFee(fee) ? fee : DEFAULT_YEARLY_FEE,
  };
}

export function estimateFor(
  { product, building, answers }: AdviserCase,
  { prices, yearlyFee }: AdviserRates
): AdviserEstimate {
  if (building === "business") return { reason: "business" };
  const special = choiceIn(answers, "special");
  if (special === "monument" || special === "damage") {
    return { reason: special };
  }
  switch (product) {
    case "heat-pump":
      return building === "apartments"
        ? { reason: "apartments" }
        : heatPumpEstimate(answers, building, prices);
    case "storage":
      return storageEstimate(answers, building, prices);
    case "renovation":
      return renovationEstimate(answers, building);
    case "tariff":
      return tariffEstimate(answers, building, yearlyFee);
  }
}

/**
 * What is stored with an Anfrage: the answers, the prices of that day and the
 * estimate made of them, so the office sees the numbers of the visitor also
 * after prices or guide values changed.
 */
export interface AdviserRequest extends AdviserCase {
  rates: AdviserRates;
  /** Null: from before it was stored; it is calculated again then. */
  estimate: StoredEstimate | null;
}

/** What the server stores, with the estimate it makes itself. */
export const requestOf = (
  parsed: AdviserCase,
  rates: AdviserRates,
  day: string = todayInVienna()
): AdviserRequest => ({
  ...parsed,
  rates,
  estimate: { day, result: estimateFor(parsed, rates) },
});

export function parseAdviserRequest(input: unknown): AdviserRequest | null {
  const parsed = parseAdviserCase(input);
  if (!parsed) return null;
  const rates = isObject(input) && isObject(input.rates) ? input.rates : {};
  const fee = readNumber(rates.yearlyFee);
  return {
    ...parsed,
    rates: {
      prices: parsePrices(rates.prices),
      yearlyFee: isFee(fee) ? fee : DEFAULT_YEARLY_FEE,
    },
    estimate: parseStoredEstimate(isObject(input) ? input.estimate : null),
  };
}
