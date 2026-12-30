/**
 * A storage added to a PV system: which size makes sense and how much more
 * of the own power stays in the house. Uses the hour-by-hour model of the
 * PV-Konfigurator. Pure.
 */
import { E_CAR_KWH_PER_KM, simulateYear } from "../pvConfigurator/energy";
import { EMPTY_PV_PLAN, newPvArea, type PvPlan } from "../pvConfigurator/plan";
import { choiceOr, numberOr } from "./assumed";
import { type AdviserPrices, priceBasis } from "./prices";
import { type AdviserAnswers, numberIn } from "./questions";
import type { AdviserEstimate, Hint } from "./result";
import {
  defaultPowerUseBasis,
  EVENING_SHARE,
  MAX_KWP,
  MAX_POWER_USE,
  MIN_KWP_PER_MWH,
  MODEL_SPREAD,
  PV_AGE_YEARS,
  STORAGE_PER_UNIT,
  storageModelBasis,
  storageSizeBasis,
} from "./storageValues";
import type { AdviserBuilding } from "./topics";
import { figure, type Range, scale } from "./values";

/** kWh a year used on site with a storage of this size. */
export function ownUseKwh(
  kwp: number,
  powerUse: number,
  eveningShare: number,
  ageYears: number,
  storageKwh: number
): number {
  // The model knows a household and a car charged in the evening. The car
  // stands for the part of the use that moves into the evening.
  const evening = powerUse * eveningShare;
  const area = {
    ...newPvArea("roof"),
    mode: "modules" as const,
    moduleCount: 1,
    moduleWp: kwp * 1000,
  };
  const household = 3500;
  const plan: PvPlan = {
    ...EMPTY_PV_PLAN,
    situation: "house",
    consumptionKwh: powerUse,
    areas: [area],
    ...(evening > 0
      ? {
          eCar: "yes" as const,
          eCarKm:
            (household * eveningShare) / (1 - eveningShare) / E_CAR_KWH_PER_KM,
        }
      : {}),
  };
  const year = simulateYear(
    plan,
    { kwp, storageKwh },
    Math.pow(0.995, ageYears)
  );
  return year.production - year.sold;
}

export function storageEstimate(
  answers: AdviserAnswers,
  building: AdviserBuilding,
  prices: AdviserPrices
): AdviserEstimate {
  const kwp = numberOr(answers, "pvKwp", building);
  const powerUse = numberOr(answers, "powerUse", building);
  if (kwp > MAX_KWP || powerUse > MAX_POWER_USE) return { reason: "size" };

  const age = choiceOr(answers, "pvAge");
  const evening = EVENING_SHARE[choiceOr(answers, "daytime")];
  const useBases =
    numberIn(answers, "powerUse") === null ? [defaultPowerUseBasis] : [];
  const hints: Hint[] = [];
  if (age === "old") hints.push({ key: "oldInverter" });
  hints.push({ key: "noEmergencyPower" });

  // Hardly any surplus: a storage would stay empty most of the time.
  if (kwp < (MIN_KWP_PER_MWH * powerUse) / 1000) {
    return {
      verdict: "unlikely",
      figures: [],
      measures: [],
      hints: [{ key: "littleSurplus" }, ...hints],
      bases: [storageSizeBasis, ...useBases],
    };
  }

  const size = scale(STORAGE_PER_UNIT, Math.min(kwp, powerUse / 1000));
  const ownUse = (storageKwh: number) =>
    ownUseKwh(kwp, powerUse, evening, PV_AGE_YEARS[age], storageKwh);
  const without = ownUse(0);
  const extra: Range = {
    from: (ownUse(size.from) - without) * (1 - MODEL_SPREAD),
    to: (ownUse(size.to) - without) * (1 + MODEL_SPREAD),
  };
  const worthCt = Math.max(
    0,
    prices.electricityCt.value - prices.feedInCt.value
  );
  return {
    verdict: "good",
    figures: [
      figure("storageSize", size, "storageKwh", [
        storageSizeBasis,
        ...useBases,
      ]),
      figure("extraOwnUse", extra, "kwh", [storageModelBasis, ...useBases]),
      figure("storageBenefit", scale(extra, worthCt / 100), "euro", [
        priceBasis(prices, "electricityCt"),
        priceBasis(prices, "feedInCt"),
      ]),
    ],
    measures: [],
    hints: [...hints, { key: "runningCostsOnly" }],
    bases: [],
  };
}
