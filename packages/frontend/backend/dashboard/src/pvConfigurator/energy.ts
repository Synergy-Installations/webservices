/**
 * What a PV system of the plan yields over the year and what that saves —
 * a deliberately simple model for Austria, not a simulation tool. One typical
 * sunny and one dull day per month are played through hour by hour with the
 * storage in between. All results are estimates and are shown as such.
 */
import { clamp, PV_LIMITS, PvArea, PvPlan, PvSituation, PvSize } from "./plan";

/** kWh per kWp and year facing south at the best tilt. */
export const BASE_YIELD = 1100;
/** Module power per m² of roof. */
export const KWP_PER_M2 = 0.23;
/** Heat the heat pump makes of one kWh of power, and its hot water in kWh. */
export const HEAT_PUMP_FACTOR = 3.5;
export const HEAT_PUMP_HOT_WATER_KWH = 600;
export const E_CAR_KWH_PER_KM = 0.2;
/** Modules lose half a percent a year. */
export const AGEING_PER_YEAR = 0.995;
/** Years we look ahead for savings and payback. */
export const YEARS = 25;

/** Usable part of the storage and its losses on the way in and out. */
const STORAGE_USABLE = 0.9;
const STORAGE_EFFICIENCY = 0.95;
/** The storage takes or gives at most half its size per hour. */
const STORAGE_POWER = 0.5;

/** Yearly power use without heating and car, in kWh. */
export const BASE_CONSUMPTION: Record<PvSituation, number> = {
  house: 3500,
  apartment: 2500,
  property: 6000,
  business: 8000,
  farm: 8000,
  other: 4000,
};

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const DAYLIGHT = [
  8.6, 10, 11.9, 13.9, 15.6, 16.4, 16, 14.5, 12.6, 10.7, 9, 8.1,
];

const share = (values: readonly number[]): number[] => {
  const sum = values.reduce((total, value) => total + value, 0);
  return values.map((value) => value / sum);
};

/** Shares per month: yield, household, heating. */
const YIELD_MONTHS = share([3, 5, 8.5, 11, 12.5, 12.5, 13, 11.5, 9, 6, 3, 2]);
const LOAD_MONTHS = share([
  9.5, 8.5, 8.5, 8, 7.5, 7.5, 7.5, 7.5, 7.5, 8.5, 9, 10.5,
]);
const HEAT_MONTHS = share([20, 16, 13, 7, 2, 0.5, 0, 0, 1.5, 6, 13, 21]);

/** Shares per hour of the day: household, car (evening), heating (even). */
const FLAT_DAY = new Array<number>(24).fill(1);
const LOAD_HOURS = share([
  2.5, 2.2, 2.1, 2, 2.1, 2.6, 4, 5.2, 4.5, 3.6, 3.5, 3.8, 4.2, 4, 3.6, 3.5, 3.8,
  4.8, 6.3, 6.8, 6.2, 5.2, 4, 3.1,
]);
const CAR_HOURS = share([
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 3, 2, 1, 0,
]);
const HEAT_HOURS = share(FLAT_DAY);

/** Yield relative to BASE_YIELD, by direction (rows) and tilt (columns). */
const TILTS = [0, 15, 30, 45, 60, 90];
const AZIMUTHS = [0, 45, 90, 135, 180];
const YIELD_TABLE = [
  [0.87, 0.96, 1, 0.99, 0.93, 0.68],
  [0.87, 0.94, 0.97, 0.94, 0.87, 0.64],
  [0.87, 0.89, 0.88, 0.82, 0.74, 0.56],
  [0.87, 0.81, 0.72, 0.6, 0.5, 0.38],
  [0.87, 0.77, 0.62, 0.48, 0.38, 0.27],
];

/** Straight line between the points; beyond the ends the last slope goes on. */
export function interpolate(
  xs: readonly number[],
  ys: readonly number[],
  x: number
): number {
  let i = 0;
  while (i < xs.length - 2 && x > xs[i + 1]) i += 1;
  const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
  return ys[i] + (ys[i + 1] - ys[i]) * t;
}

export function relativeYield(azimuth: number, tilt: number): number {
  const steepness = clamp(tilt, 0, 90);
  const byDirection = YIELD_TABLE.map((row) =>
    interpolate(TILTS, row, steepness)
  );
  return clamp(
    interpolate(AZIMUTHS, byDirection, Math.min(180, Math.abs(azimuth))),
    0.2,
    1.05
  );
}

export const areaKwp = (area: PvArea): number =>
  area.mode === "modules"
    ? (area.moduleCount * area.moduleWp) / 1000
    : area.areaM2 * KWP_PER_M2;

/** The areas that count: switched on and with room for modules. */
export const activeAreas = (plan: PvPlan): PvArea[] =>
  plan.areas.filter((area) => area.active && areaKwp(area) > 0);

/** Power that fits on all active areas. */
export const roofKwp = (plan: PvPlan): number =>
  activeAreas(plan).reduce((sum, area) => sum + areaKwp(area), 0);

/** Yield at the best place on the roof; a company can have its own value. */
const bestYield = (plan: PvPlan): number => plan.own?.yieldKwh ?? BASE_YIELD;

/** kWh per kWp and year, averaged over the active areas. */
export function averageYield(plan: PvPlan): number {
  const total = roofKwp(plan);
  if (!total) return bestYield(plan) * 0.9;
  return (
    (activeAreas(plan).reduce(
      (sum, area) =>
        sum + areaKwp(area) * relativeYield(area.azimuth, area.tilt),
      0
    ) /
      total) *
    bestYield(plan)
  );
}

export interface Consumption {
  base: number;
  heating: number;
  eCar: number;
  total: number;
}

/** Our estimate of the yearly power use from the answers. */
export function estimateConsumption(plan: PvPlan): Consumption {
  const base = plan.situation
    ? BASE_CONSUMPTION[plan.situation]
    : BASE_CONSUMPTION.house;
  let heating = 0;
  if (plan.heating === "electric") {
    heating = plan.heatingKwh;
  } else if (
    plan.heating !== "none" &&
    plan.heatedAreaM2 > 0 &&
    plan.heatDemand > 0
  ) {
    heating =
      (plan.heatedAreaM2 * plan.heatDemand) / HEAT_PUMP_FACTOR +
      HEAT_PUMP_HOT_WATER_KWH;
  }
  const eCar = plan.eCar === "no" ? 0 : plan.eCarKm * E_CAR_KWH_PER_KM;
  return { base, heating, eCar, total: base + heating + eCar };
}

/** The power use we calculate with; a typed total is split like the estimate. */
export function consumptionOf(plan: PvPlan): Consumption {
  const estimate = estimateConsumption(plan);
  const total = plan.consumptionKwh ?? estimate.total;
  const factor = estimate.total ? total / estimate.total : 1;
  return {
    base: estimate.base * factor,
    heating: estimate.heating * factor,
    eCar: estimate.eCar * factor,
    total,
  };
}

/** The nearest storage there is, if a company only has some sizes. */
function storageThatFits(plan: PvPlan, kwh: number): number {
  const sizes = plan.own?.storageSizes ?? [];
  return sizes.length
    ? sizes.reduce((best, size) =>
        Math.abs(size - kwh) < Math.abs(best - kwh) ? size : best
      )
    : kwh;
}

const oneDecimal = (value: number): number => Math.round(value * 10) / 10;

/** Upper ends of the two size sliders. */
export function sizeLimits(plan: PvPlan): PvSize {
  return {
    kwp: oneDecimal(Math.min(roofKwp(plan), PV_LIMITS.kwp)),
    storageKwh: clamp(
      Math.ceil((consumptionOf(plan).total / 1000) * 1.7),
      20,
      PV_LIMITS.storageKwh
    ),
  };
}

/** A system that covers the yearly power use, with a storage to match. */
export function suggestSize(plan: PvPlan): PvSize {
  const { total } = consumptionOf(plan);
  const limits = sizeLimits(plan);
  return {
    kwp: oneDecimal(
      clamp(total / averageYield(plan), Math.min(1, limits.kwp), limits.kwp)
    ),
    storageKwh: storageThatFits(
      plan,
      clamp(Math.round((total / 1000) * 1.7), 0, limits.storageKwh)
    ),
  };
}

/** The size chosen by the visitor as far as it fits, else our suggestion. */
export function sizeOf(plan: PvPlan): PvSize {
  const limits = sizeLimits(plan);
  if (!plan.size || plan.size.kwp > limits.kwp || plan.size.kwp <= 0) {
    return suggestSize(plan);
  }
  return {
    kwp: plan.size.kwp,
    storageKwh: plan.own?.storageSizes.length
      ? storageThatFits(plan, plan.size.storageKwh)
      : clamp(plan.size.storageKwh, 0, limits.storageKwh),
  };
}

/** Share of a day's yield per hour; the sun reaches west roofs later. */
function dayShape(month: number, azimuth: number): number[] {
  const summerTime = month >= 3 && month <= 9 ? 1 : 0;
  const noon = 12.8 + summerTime + (clamp(azimuth, -180, 180) / 90) * 1.6;
  const length =
    DAYLIGHT[month] *
    (1 + 0.12 * Math.abs(Math.sin((azimuth * Math.PI) / 180)));
  const hours = FLAT_DAY.map((_, hour) => {
    const x = hour + 0.5 - noon;
    return Math.abs(x) < length / 2
      ? Math.pow(Math.cos((Math.PI * x) / length), 1.4)
      : 0;
  });
  return share(hours.some((value) => value > 0) ? hours : FLAT_DAY);
}

export interface MonthResult {
  /** kWh in this month. */
  production: number;
  consumption: number;
}

export interface YearResult {
  /** kWh per year. */
  production: number;
  consumption: number;
  /** From the grid and into the grid. */
  bought: number;
  sold: number;
  /** Part of the power use covered by the own system (0 to 1). */
  autarky: number;
  /** Part of the yield used on site (0 to 1). */
  ownUse: number;
  months: MonthResult[];
}

/**
 * One year with the given size. `ageing` is what is left of the module power
 * (1 = new). The chosen power is spread over the active areas in proportion.
 */
export function simulateYear(
  plan: PvPlan,
  size: PvSize,
  ageing = 1
): YearResult {
  const areas = activeAreas(plan);
  const total = roofKwp(plan);
  const scale = total ? (size.kwp / total) * ageing : 0;
  const use = consumptionOf(plan);
  const capacity = size.storageKwh * STORAGE_USABLE;
  const maxPower = Math.max(0.01, size.storageKwh * STORAGE_POWER);

  const year = { production: 0, consumption: 0, bought: 0, sold: 0 };
  const months = DAYS.map((days, month): MonthResult => {
    const pv = new Array<number>(24).fill(0);
    let production = 0;
    for (const area of areas) {
      const yieldKwh = area.offMonths.includes(month)
        ? 0
        : areaKwp(area) *
          scale *
          bestYield(plan) *
          relativeYield(area.azimuth, area.tilt) *
          YIELD_MONTHS[month];
      production += yieldKwh;
      dayShape(month, area.azimuth).forEach((part, hour) => {
        pv[hour] += (yieldKwh / days) * part;
      });
    }

    const base = use.base * LOAD_MONTHS[month];
    const heating = use.heating * HEAT_MONTHS[month];
    const eCar = use.eCar / 12;
    const load = FLAT_DAY.map(
      (_, hour) =>
        (base * LOAD_HOURS[hour] +
          heating * HEAT_HOURS[hour] +
          eCar * CAR_HOURS[hour]) /
        days
    );

    let bought = 0;
    let sold = 0;
    // Half the days are sunny, half are dull.
    for (const weather of [1.5, 0.5]) {
      let charge = 0;
      let dayBought = 0;
      let daySold = 0;
      // The second round starts with what the storage holds at midnight.
      for (let round = 0; round < 2; round += 1) {
        dayBought = 0;
        daySold = 0;
        for (let hour = 0; hour < 24; hour += 1) {
          const available = pv[hour] * weather;
          const direct = Math.min(available, load[hour]);
          const surplus = available - direct;
          const missing = load[hour] - direct;
          if (surplus > 0) {
            const stored =
              capacity > 0
                ? Math.min(
                    surplus,
                    maxPower,
                    (capacity - charge) / STORAGE_EFFICIENCY
                  )
                : 0;
            charge += stored * STORAGE_EFFICIENCY;
            daySold += surplus - stored;
          } else if (missing > 0) {
            const taken =
              capacity > 0
                ? Math.min(missing, maxPower, charge * STORAGE_EFFICIENCY)
                : 0;
            charge -= taken / STORAGE_EFFICIENCY;
            dayBought += missing - taken;
          }
        }
      }
      bought += dayBought / 2;
      sold += daySold / 2;
    }

    const consumption = base + heating + eCar;
    year.production += production;
    year.consumption += consumption;
    year.bought += bought * days;
    year.sold += sold * days;
    return { production, consumption };
  });

  const fixedShare = plan.own?.ownUsePercent ?? null;
  if (fixedShare !== null) {
    // The company says what is used on site; nobody uses more than he needs.
    const used = Math.min(
      (year.production * fixedShare) / 100,
      year.consumption
    );
    year.bought = year.consumption - used;
    year.sold = year.production - used;
  }

  return {
    ...year,
    autarky: year.consumption ? 1 - year.bought / year.consumption : 0,
    ownUse: year.production ? 1 - year.sold / year.production : 0,
    months,
  };
}

export interface PlanResult {
  size: PvSize;
  /** The first year, with new modules. */
  year: YearResult;
  /** Power costs per year in euro, for YEARS years. */
  costWithout: number[];
  costWith: number[];
  savings: number[];
}

/** Everything the result page shows about the plan, prices aside. */
export function evaluatePlan(plan: PvPlan): PlanResult | null {
  if (!roofKwp(plan)) return null;
  const size = sizeOf(plan);
  const years = Array.from({ length: YEARS }, (_, k) =>
    simulateYear(plan, size, Math.pow(AGEING_PER_YEAR, k))
  );
  const priceIn = (k: number): number =>
    (plan.purchaseCt / 100) * Math.pow(1 + plan.risePercent / 100, k);
  const costWithout = years.map((y, k) => y.consumption * priceIn(k));
  const costWith = years.map(
    (y, k) => y.bought * priceIn(k) - (y.sold * plan.feedInCt) / 100
  );
  return {
    size,
    year: years[0],
    costWithout,
    costWith,
    savings: costWithout.map((cost, k) => cost - costWith[k]),
  };
}

/** Years until the savings have paid `cost`; null if not within YEARS. */
export function paybackYears(
  savings: readonly number[],
  cost: number
): number | null {
  let paid = 0;
  for (let k = 0; k < savings.length; k += 1) {
    if (paid + savings[k] >= cost) {
      return savings[k] > 0 ? k + (cost - paid) / savings[k] : k;
    }
    paid += savings[k];
  }
  return null;
}

export const sumOfYears = (values: readonly number[], years: number): number =>
  values.slice(0, years).reduce((sum, value) => sum + value, 0);
