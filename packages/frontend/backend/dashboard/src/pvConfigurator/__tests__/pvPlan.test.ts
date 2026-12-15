import { describe, expect, it } from "vitest";
import {
  activeAreas,
  areaKwp,
  consumptionOf,
  estimateConsumption,
  evaluatePlan,
  paybackYears,
  relativeYield,
  roofKwp,
  simulateYear,
  sizeLimits,
  sizeOf,
  suggestSize,
} from "../energy";
import {
  customerTypeOf,
  EMPTY_PV_PLAN,
  findPostalCode,
  newPvArea,
  normalizeAzimuth,
  parsePvPlan,
  PV_LIMITS,
  PvArea,
  PvPlan,
} from "../plan";
import { findPlace } from "../postalCodes";

const area = (changes: Partial<PvArea> = {}): PvArea => ({
  ...newPvArea("area-1"),
  areaM2: 40,
  ...changes,
});

const plan = (changes: Partial<PvPlan> = {}): PvPlan => ({
  ...EMPTY_PV_PLAN,
  situation: "house",
  areas: [area()],
  ...changes,
});

describe("power use", () => {
  it("starts from the kind of building", () => {
    expect(estimateConsumption(plan()).total).toBe(3500);
    expect(estimateConsumption(plan({ situation: "farm" })).total).toBe(8000);
  });

  it("adds the heat pump with its hot water, the car and electric heating", () => {
    const heatPump = plan({
      heating: "heatPumpPlanned",
      heatedAreaM2: 140,
      heatDemand: 50,
      eCar: "yes",
      eCarKm: 10_000,
    });
    expect(estimateConsumption(heatPump)).toEqual({
      base: 3500,
      heating: 2600,
      eCar: 2000,
      total: 8100,
    });
    expect(
      estimateConsumption(plan({ heating: "electric", heatingKwh: 6000 })).total
    ).toBe(9500);
  });

  it("ignores details of answers that no longer apply", () => {
    const changed = plan({
      heating: "none",
      heatingKwh: 6000,
      heatedAreaM2: 140,
      heatDemand: 50,
      eCar: "no",
      eCarKm: 10_000,
    });
    expect(estimateConsumption(changed).total).toBe(3500);
  });

  it("splits a typed total like the estimate", () => {
    const typed = consumptionOf(
      plan({ eCar: "yes", eCarKm: 17_500, consumptionKwh: 3500 })
    );
    expect(typed).toEqual({ base: 1750, heating: 0, eCar: 1750, total: 3500 });
  });
});

describe("yield", () => {
  it("is best facing south, the same to the east and west, least to the north", () => {
    expect(relativeYield(0, 30)).toBe(1);
    expect(relativeYield(-90, 30)).toBe(relativeYield(90, 30));
    expect(relativeYield(180, 30)).toBeLessThan(relativeYield(90, 30));
    // A flat roof yields the same whatever the direction.
    expect(relativeYield(180, 0)).toBe(relativeYield(0, 0));
  });

  it("counts m² or modules, and only areas that are switched on", () => {
    const modules = area({ mode: "modules", moduleCount: 20, moduleWp: 450 });
    expect(areaKwp(modules)).toBe(9);
    const both = plan({ areas: [modules, area({ active: false })] });
    expect(activeAreas(both)).toHaveLength(1);
    expect(roofKwp(both)).toBe(9);
  });
});

describe("size and year", () => {
  it("matches the reference case: 3,500 kWh, 40 m² facing north", () => {
    const north = plan({ areas: [area({ azimuth: 180 })] });
    expect(suggestSize(north)).toEqual({ kwp: 5.1, storageKwh: 6 });
    const result = evaluatePlan(north);
    expect(Math.round((result?.year.autarky ?? 0) * 100)).toBe(65);
  });

  it("keeps the energy balance", () => {
    const { year } = evaluatePlan(plan())!;
    const usedOnSite = year.production - year.sold;
    const covered = year.consumption - year.bought;
    // What the storage loses is used on site but covers nothing.
    expect(usedOnSite).toBeGreaterThanOrEqual(covered);
    expect(usedOnSite - covered).toBeLessThan(usedOnSite * 0.1);
    expect(
      year.months.reduce((sum, month) => sum + month.production, 0)
    ).toBeCloseTo(year.production, 6);
  });

  it("gets more independent with a storage and less with snow on the roof", () => {
    const size = { kwp: 6, storageKwh: 0 };
    const without = simulateYear(plan(), size);
    const withStorage = simulateYear(plan(), { ...size, storageKwh: 8 });
    expect(withStorage.autarky).toBeGreaterThan(without.autarky);
    const snow = plan({ areas: [area({ offMonths: [0, 11] })] });
    const winter = simulateYear(snow, size);
    expect(winter.months[0].production).toBe(0);
    expect(winter.production).toBeLessThan(without.production);
  });

  it("suggests no more than fits on the roof", () => {
    const small = plan({ areas: [area({ areaM2: 10 })] });
    expect(suggestSize(small).kwp).toBe(2.3);
    expect(sizeLimits(small)).toEqual({ kwp: 2.3, storageKwh: 20 });
  });

  it("allows more for a farm, up to the limit", () => {
    const farm = plan({
      situation: "farm",
      consumptionKwh: 40_000,
      areas: [area({ areaM2: 900 })],
    });
    expect(sizeLimits(farm)).toEqual({ kwp: PV_LIMITS.kwp, storageKwh: 68 });
    expect(suggestSize(farm)).toEqual({ kwp: 36.4, storageKwh: 68 });
  });

  it("keeps the chosen size until the roof gets too small for it", () => {
    const chosen = plan({ size: { kwp: 8, storageKwh: 12 } });
    expect(sizeOf(chosen)).toEqual({ kwp: 8, storageKwh: 12 });
    const smaller = { ...chosen, areas: [area({ areaM2: 20 })] };
    expect(sizeOf(smaller)).toEqual(suggestSize(smaller));
  });

  it("has no result without a roof", () => {
    expect(evaluatePlan(plan({ areas: [] }))).toBeNull();
    expect(evaluatePlan(plan({ areas: [area({ areaM2: 0 })] }))).toBeNull();
  });
});

describe("savings", () => {
  it("rise with the power price", () => {
    const steady = evaluatePlan(plan({ risePercent: 0 }))!;
    const rising = evaluatePlan(plan({ risePercent: 5 }))!;
    expect(rising.savings[0]).toBeCloseTo(steady.savings[0], 6);
    expect(rising.savings[14]).toBeGreaterThan(steady.savings[14]);
  });

  it("give the payback in years, also within a year", () => {
    expect(paybackYears([1000, 1000, 1000], 2500)).toBe(2.5);
    expect(paybackYears([1000, 1000, 1000], 0)).toBe(0);
    expect(paybackYears([1000, 1000, 1000], 4000)).toBeNull();
  });
});

describe("customer", () => {
  it("is a company for business and farm unless chosen otherwise", () => {
    expect(customerTypeOf(plan())).toBe("private");
    expect(customerTypeOf(plan({ situation: "farm" }))).toBe("company");
    expect(
      customerTypeOf(plan({ situation: "farm", customerType: "private" }))
    ).toBe("private");
  });
});

describe("parsePvPlan", () => {
  it("returns a valid plan unchanged", () => {
    const full = plan({
      postalCode: "3100",
      heating: "heatPump",
      heatedAreaM2: 120,
      heatDemand: 40,
      consumptionKwh: 5200,
      size: { kwp: 7.5, storageKwh: 10 },
      subsidyEur: 1200,
      system: "System A",
      customerType: "company",
      areas: [
        area({
          offMonths: [0, 11],
          polygon: [
            [48.2, 16.3],
            [48.2001, 16.3],
            [48.2001, 16.3002],
          ],
        }),
      ],
    });
    expect(parsePvPlan(JSON.parse(JSON.stringify(full)))).toEqual(full);
  });

  it("rejects what is no plan", () => {
    for (const input of [null, "plan", [], {}, { version: 2 }]) {
      expect(parsePvPlan(input)).toBeNull();
    }
  });

  it("falls back to the defaults and keeps numbers within the limits", () => {
    const parsed = parsePvPlan({
      version: 1,
      situation: "castle",
      postalCode: "A-31",
      heating: "coal",
      consumptionKwh: -5,
      purchaseCt: 900,
      feedInCt: "7",
      size: { kwp: 5000, storageKwh: Number.NaN },
      system: "x".repeat(500),
      areas: [
        { mount: "roof" },
        { mount: "pitched", areaM2: 1e9, azimuth: 720, offMonths: [1, 99] },
        ...Array.from({ length: 50 }, () => ({ mount: "flat", areaM2: 10 })),
      ],
    })!;
    expect(parsed.situation).toBeNull();
    expect(parsed.postalCode).toBe("");
    expect(parsed.heating).toBe("none");
    expect(parsed.consumptionKwh).toBeNull();
    expect(parsed.purchaseCt).toBe(PV_LIMITS.purchaseCt.max);
    expect(parsed.feedInCt).toBe(EMPTY_PV_PLAN.feedInCt);
    expect(parsed.size).toEqual({ kwp: PV_LIMITS.kwp, storageKwh: 0 });
    expect(parsed.system).toHaveLength(60);
    expect(parsed.areas).toHaveLength(PV_LIMITS.areas - 1);
    expect(parsed.areas[0]).toMatchObject({
      covering: "tiles",
      areaM2: PV_LIMITS.areaM2,
      azimuth: 180,
      offMonths: [1],
    });
  });

  it("keeps a drawing only with at least three valid corners", () => {
    const withPolygon = (polygon: unknown) =>
      parsePvPlan({ version: 1, areas: [{ mount: "flat", polygon }] })!.areas[0]
        .polygon;
    const corner = [48.2, 16.3];
    expect(withPolygon([corner, corner])).toEqual([]);
    expect(withPolygon([corner, corner, ["48", 16]])).toEqual([]);
    expect(withPolygon([corner, corner, corner])).toHaveLength(3);
    expect(withPolygon(Array.from({ length: 500 }, () => corner))).toHaveLength(
      PV_LIMITS.corners
    );
  });
});

describe("places", () => {
  it("finds the postal code in an address", () => {
    expect(findPostalCode("Musterstraße 5, 3100 St. Pölten")).toBe("3100");
    expect(findPostalCode("Musterstraße 12345")).toBe("");
    expect(findPostalCode("")).toBe("");
  });

  it("knows where a postal code is, or the closest one", () => {
    const [lat, lng] = findPlace("1010")!;
    expect(lat).toBeCloseTo(48.21, 1);
    expect(lng).toBeCloseTo(16.37, 1);
    const [vorarlbergLat, vorarlbergLng] = findPlace("6900")!;
    expect(vorarlbergLat).toBeCloseTo(47.5, 0);
    expect(vorarlbergLng).toBeCloseTo(9.7, 0);
    // 3109 is a company postal code next to 3108.
    expect(findPlace("3109")).not.toBeNull();
    expect(findPlace("7999")).toBeNull();
    expect(findPlace("31")).toBeNull();
  });

  it("turns any angle into the azimuth we use", () => {
    expect(normalizeAzimuth(0)).toBe(0);
    expect(normalizeAzimuth(270)).toBe(-90);
    expect(normalizeAzimuth(-180)).toBe(180);
    expect(normalizeAzimuth(540)).toBe(180);
  });
});
