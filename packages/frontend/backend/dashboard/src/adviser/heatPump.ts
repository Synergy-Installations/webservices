/**
 * Heat pump: how much heat the house needs, how strong the heat pump would
 * be, how much power it takes and what that costs compared with today. A
 * first range, no replacement for a heating load calculation. Pure.
 */
import { choiceOr, numberOr } from "./assumed";
import {
  buildingAgeOf,
  EFFICIENCY,
  efficiencyBasis,
  ENERGY_CONTENT,
  energyContentBasis,
  factorHalfBasis,
  FULL_LOAD_HOURS,
  fullLoadBasis,
  GROSS_PER_LIVING_AREA,
  grossAreaBasis,
  HIGH_DEMAND_PER_M2,
  MAX_LOAD_KW,
  REAL_USE,
  realUseBasis,
  sharedWallsBasis,
  suitabilityBasis,
  typologyBasis,
  YEARLY_FACTOR,
  yearlyFactorBasis,
} from "./heatPumpValues";
import {
  type AdviserPrices,
  PRICE_SPREAD,
  priceBasis,
  type PriceKey,
  priceSpreadBasis,
} from "./prices";
import {
  type AdviserAnswers,
  choiceIn,
  type Fuel,
  fuelOf,
  numberIn,
} from "./questions";
import type { AdviserBuilding } from "./topics";
import {
  type Basis,
  divide,
  type Figure,
  figure,
  middle,
  type Range,
  scale,
  times,
} from "./values";
import type { AdviserEstimate, Hint, Verdict } from "./result";

const PRICE_OF: Record<Fuel, PriceKey> = {
  gas: "gasCt",
  oil: "oilCt",
  wood: "pelletsCt",
  electric: "electricityCt",
  district: "districtCt",
};

type Home = Exclude<AdviserBuilding, "business">;

/** kWh per m² gross floor area as people really use it. */
export function demandPerArea(
  year: number,
  building: Home,
  insulation: "none" | "partly" | "full" | null
): Range {
  const age = buildingAgeOf(year);
  const usual =
    building === "house"
      ? age.asBuilt
      : { from: age.asBuilt.from, to: middle(age.asBuilt) };
  // New houses are well insulated as built.
  if (!age.renovated) return usual;
  const none = scale(usual, REAL_USE);
  const full = age.renovated[building];
  const partly = {
    from: (full.to + none.from) / 2,
    to: (full.to + none.to) / 2,
  };
  switch (insulation) {
    case "none":
      return none;
    case "partly":
      return partly;
    case "full":
      return full;
    default:
      return { from: partly.from, to: none.to };
  }
}

const spread = (value: Range): Range => ({
  from: value.from * (1 - PRICE_SPREAD),
  to: value.to * (1 + PRICE_SPREAD),
});

export function heatPumpEstimate(
  answers: AdviserAnswers,
  building: Home,
  prices: AdviserPrices
): AdviserEstimate {
  const year = numberOr(answers, "constructionYear", building);
  const area = numberOr(answers, "livingArea", building);
  const fuel = fuelOf(answers);
  const use = fuel && numberIn(answers, "fuelUse");
  const bases: Basis[] = [];

  let heat: Range;
  if (fuel && use) {
    heat = scale(EFFICIENCY[fuel], use * ENERGY_CONTENT[fuel]);
  } else {
    heat = scale(
      demandPerArea(year, building, choiceIn(answers, "insulation")),
      area * GROSS_PER_LIVING_AREA
    );
    bases.push(typologyBasis, realUseBasis, grossAreaBasis);
    if (building !== "house") bases.push(sharedWallsBasis);
  }
  if (fuel === "oil" || fuel === "wood") bases.push(energyContentBasis(fuel));
  if (fuel && EFFICIENCY[fuel].from < 1) bases.push(efficiencyBasis);

  const load = divide(heat, FULL_LOAD_HOURS);
  if (load.from > MAX_LOAD_KW) return { reason: "size" };

  const emission = choiceOr(answers, "emission");
  const power = divide(heat, YEARLY_FACTOR[emission]);
  const newCost = spread(scale(power, prices.electricityCt.value / 100));
  bases.push(
    fullLoadBasis,
    yearlyFactorBasis,
    factorHalfBasis(emission),
    priceBasis(prices, "electricityCt")
  );

  const figures: Figure[] = [
    figure("heat", heat, "kwh"),
    figure("load", load, "kw"),
    figure("heatPumpPower", power, "kwh"),
  ];

  let verdict: Verdict = "open";
  if (fuel) {
    const cost = prices[PRICE_OF[fuel]].value / 100;
    const fuelUse: Range = use
      ? { from: use, to: use }
      : scale(divide(heat, EFFICIENCY[fuel]), 1 / ENERGY_CONTENT[fuel]);
    const today = spread(times(fuelUse, { from: cost, to: cost }));
    figures.push(figure("costToday", today, "euro"));
    if (fuel !== "electric") bases.push(priceBasis(prices, PRICE_OF[fuel]));
    if (middle(newCost) < middle(today) * 0.9) verdict = "good";
    if (middle(newCost) > middle(today)) verdict = "unlikely";
  }
  figures.push(figure("costHeatPump", newCost, "euro"));
  bases.push(priceSpreadBasis);

  const hints: Hint[] = [];
  if (middle(heat) / area >= HIGH_DEMAND_PER_M2) {
    hints.push({ key: "envelopeFirst" });
  }
  hints.push({ key: "test55" }, { key: "runningCostsOnly" });
  bases.push(suitabilityBasis);
  return { verdict, figures, measures: [], hints, bases };
}
