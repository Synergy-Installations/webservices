/**
 * A tariff that follows the exchange: advantage = f · V · Δp − G, and what
 * a dear week costs on top. No advice on contracts. Pure.
 */
import { choiceOr, numberOr } from "./assumed";
import { type AdviserAnswers, choiceIn, numberIn } from "./questions";
import type { AdviserEstimate, Hint } from "./result";
import { defaultPowerUseBasis, MAX_POWER_USE } from "./storageValues";
import {
  BAD_WEEK_CT,
  badWeekBasis,
  PRICE_GAP_CT,
  priceGapBasis,
  SHIFTABLE,
  shiftableBasis,
  smartMeterBasis,
  VAT,
  yearlyFeeBasis,
} from "./tariffValues";
import type { AdviserBuilding } from "./topics";
import { type Basis, figure, type Range, scale, times } from "./values";

/** Euro a year: share · use · price difference − fixed costs. */
export function tariffAdvantage(
  share: Range,
  powerUse: number,
  priceGapCt: Range,
  yearlyFee: number
): Range {
  const saved = scale(times(share, priceGapCt), powerUse / 100);
  return { from: saved.from - yearlyFee, to: saved.to - yearlyFee };
}

export function tariffEstimate(
  answers: AdviserAnswers,
  building: AdviserBuilding,
  yearlyFee: number
): AdviserEstimate {
  const powerUse = numberOr(answers, "powerUse", building);
  if (powerUse > MAX_POWER_USE) return { reason: "size" };
  const choice = choiceOr(answers, "shiftable");
  const advantage = tariffAdvantage(
    SHIFTABLE[choice],
    powerUse,
    PRICE_GAP_CT,
    yearlyFee
  );
  const badWeek = scale(BAD_WEEK_CT, (powerUse / 52) * (VAT / 100));

  const hints: Hint[] = [];
  const useBases: Basis[] =
    numberIn(answers, "powerUse") === null ? [defaultPowerUseBasis] : [];
  const bases: Basis[] = [];
  if (choiceIn(answers, "smartMeter") !== "yes") {
    hints.push({ key: "smartMeter" });
    bases.push(smartMeterBasis);
  }
  hints.push({ key: "badWeekReserve" }, { key: "noContractAdvice" });
  return {
    verdict:
      advantage.from > 0 ? "good" : advantage.to > 0 ? "open" : "unlikely",
    figures: [
      figure("tariffAdvantage", advantage, "euro", [
        shiftableBasis(choice),
        priceGapBasis,
        yearlyFeeBasis(yearlyFee),
        ...useBases,
      ]),
      figure("badWeek", badWeek, "euro", [badWeekBasis, ...useBases]),
    ],
    measures: [],
    hints,
    bases,
  };
}
