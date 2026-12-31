import { describe, expect, it } from "vitest";
import { EMPTY_PV_PLAN, newPvArea, PvArea, PvPlan } from "../plan";
import {
  checkPriceList,
  describePriceList,
  exactPrices,
  guidePrices,
  parsePriceList,
  PvPriceList,
  ROOF_NAMES,
} from "../prices";
import { samplePriceList } from "../samplePriceList";

/** An invented list: 1,000 per kWp, 500 per kWh; "B" costs twice as much. */
const table = (factor: number): number[][][] =>
  [5, 10, 20].map((kw) =>
    [0, 10, 20].map((kwh) => [
      600 * kw * factor,
      300 * kw * factor,
      500 * kwh * factor,
      100 * kw * factor,
    ])
  );
const CONS = ["Ziegel", "Trapezdach", "Flachdach Süd", "Flachdach Ost-West"];
const rawList = {
  KW: [5, 10, 20],
  ST: [0, 10, 20],
  CONS,
  stand: "2026-01-31",
  quelle: "Test",
  P: {
    Privat: { B: table(2), A: table(1) },
    Firma: { B: table(2), A: table(1) },
  },
  C: {
    Privat: { B: [0, -50, 100, 200], A: [0, -50, 100, 200] },
    Firma: { B: [0, -50, 100, 200], A: [0, -50, 100, 200] },
  },
};

const parsed = parsePriceList(rawList);
if ("error" in parsed) throw new Error(parsed.error);
const list: PvPriceList = parsed.list;

const area = (changes: Partial<PvArea> = {}): PvArea => ({
  ...newPvArea("area-1", changes.mount),
  areaM2: 200,
  ...changes,
});
const plan = (changes: Partial<PvPlan> = {}): PvPlan => ({
  ...EMPTY_PV_PLAN,
  situation: "house",
  areas: [area()],
  size: { kwp: 10, storageKwh: 10 },
  ...changes,
});

describe("checkPriceList", () => {
  const surcharges = { A: ROOF_NAMES.map(() => 10) };
  const prices = { A: table(1) };
  const whole = {
    ...rawList,
    CONS: ROOF_NAMES,
    P: { Privat: prices, Firma: prices },
    C: { Privat: surcharges, Firma: surcharges },
  };
  const errorOf = (input: unknown) => {
    const result = checkPriceList(input);
    return "error" in result ? result.error : null;
  };

  it("takes a list with every kind of roof, also the empty one to fill in", () => {
    expect(errorOf(whole)).toBeNull();
    expect(errorOf(samplePriceList("2026-01-31"))).toBeNull();
  });

  it("names the roofs that are missing or written differently", () => {
    const CONS = ROOF_NAMES.map((name) =>
      name === "Flachdach Ost-West" ? "Flachdach Ost/West" : name
    );
    const error = errorOf({ ...whole, CONS });
    expect(error).toContain("Unbekannt: „Flachdach Ost/West“.");
    expect(error).toContain("Es fehlen: „Flachdach Ost-West“.");
    expect(
      errorOf({ ...whole, CONS: [...ROOF_NAMES.slice(1), ROOF_NAMES[1]] })
    ).toContain("Doppelt");
    // Everything else is checked first, as always.
    expect(errorOf({ ...whole, stand: "gestern" })).toContain("Datum");
  });

  it("wants the price without a battery", () => {
    expect(errorOf({ ...whole, ST: [5, 10, 20] })).toContain("bei 0");
  });

  it("a list that is stored already can still be read", () => {
    expect(parsePriceList(rawList)).toHaveProperty("list");
  });
});

describe("parsePriceList", () => {
  it("takes over the list without extra fields", () => {
    expect(list).not.toHaveProperty("quelle");
    expect(describePriceList(list)).toEqual({
      stand: "2026-01-31",
      systems: ["B", "A"],
      maxKwp: 20,
      maxStorageKwh: 20,
    });
  });

  it.each([
    ["no object", null],
    ["no steps", { ...rawList, KW: [] }],
    ["steps out of order", { ...rawList, KW: [10, 5, 20] }],
    ["text instead of numbers", { ...rawList, ST: ["0", "10", "20"] }],
    ["no roofs", { ...rawList, CONS: [] }],
    ["no date", { ...rawList, stand: "gestern" }],
    ["an impossible date", { ...rawList, stand: "2026-13-45" }],
    ["no systems", { ...rawList, P: { Privat: {}, Firma: {} } }],
    [
      "no prices for companies",
      { ...rawList, P: { Privat: rawList.P.Privat } },
    ],
    [
      "a system missing for companies",
      {
        ...rawList,
        P: { ...rawList.P, Firma: { A: rawList.P.Firma.A } },
      },
    ],
    [
      "a row too short",
      {
        ...rawList,
        P: {
          ...rawList.P,
          Privat: { ...rawList.P.Privat, A: table(1).slice(1) },
        },
      },
    ],
    [
      "a negative price",
      { ...rawList, P: { ...rawList.P, Privat: { A: table(-1) } } },
    ],
    [
      "a surcharge missing",
      { ...rawList, C: { ...rawList.C, Firma: { A: [0], B: [0] } } },
    ],
  ])("rejects a list with %s", (_, input) => {
    const result = parsePriceList(input);
    expect(result).toHaveProperty("error");
  });
});

describe("exactPrices", () => {
  it("adds VAT for private customers only, cheapest system first", () => {
    const net = 10 * 1000 + 10 * 500;
    expect(exactPrices(list, plan())).toEqual([
      { system: "A", net, total: net * 1.2 },
      { system: "B", net: net * 2, total: net * 2 * 1.2 },
    ]);
    const company = exactPrices(list, plan({ customerType: "company" }))!;
    expect(company[0].total).toBe(net);
  });

  it("uses the kind of roof of the largest active area", () => {
    const priceFor = (areas: PvArea[]): number =>
      exactPrices(list, plan({ areas }))![0].net;
    const tiles = priceFor([area()]);
    expect(priceFor([area({ covering: "trapezoid" })])).toBe(tiles - 500);
    expect(priceFor([area({ mount: "flat" })])).toBe(tiles + 1000);
    expect(priceFor([area({ mount: "flat", azimuth: -90 })])).toBe(
      tiles + 2000
    );
    const small = area({ mount: "flat", areaM2: 50 });
    expect(priceFor([small, area()])).toBe(tiles);
    expect(priceFor([small, area({ active: false })])).toBe(tiles + 1000);
  });
});

describe("guidePrices", () => {
  it("shows a rounded range, never the exact price", () => {
    expect(guidePrices(list, plan())).toEqual({
      status: "ok",
      customerType: "private",
      stand: "2026-01-31",
      // 18,000 and 36,000 including VAT, 10 percent down and up.
      prices: [
        { system: "A", from: 16_000, to: 20_000 },
        { system: "B", from: 32_000, to: 40_000 },
      ],
    });
  });

  it("leaves the price to the personal offer where the list ends", () => {
    const reasonFor = (changes: Partial<PvPlan>, prices = list) => {
      const result = guidePrices(prices, plan(changes));
      return result.status === "personal" ? result.reason : null;
    };
    expect(reasonFor({ size: { kwp: 25, storageKwh: 10 } })).toBe("size");
    expect(
      reasonFor({
        consumptionKwh: 30_000,
        size: { kwp: 20, storageKwh: 30 },
      })
    ).toBe("size");
    expect(reasonFor({ areas: [area({ mount: "facade" })] })).toBe("roof");
    expect(reasonFor({ areas: [area({ mount: "balcony" })] })).toBe("roof");
    expect(reasonFor({ areas: [] })).toBe("noArea");
    expect(guidePrices(null, plan())).toEqual({
      status: "personal",
      reason: "noPrices",
    });
  });
});
