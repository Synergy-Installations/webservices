import { describe, expect, it } from "vitest";
import { evaluatePlan, sizeOf } from "../energy";
import {
  fitPlan,
  isInRegion,
  newPlan,
  officePriceRows,
  ownGuidePrices,
  parsePvOptions,
  type PvOptions,
  readPvOptions,
  shownPvOptions,
  STANDARD_PV_OPTIONS,
  writeRegions,
} from "../options";
import { EMPTY_PV_PLAN, newPvArea, parsePvPlan, type PvPlan } from "../plan";
import { parsePriceList } from "../prices";

const TODAY = "2027-01-10";
const basis = { source: "Muster", assumed: true, asOf: "2027-01-01" };
const typed = {
  ...STANDARD_PV_OPTIONS,
  modules: [
    { key: "m1", name: "Modul Eins", wp: "440" },
    { key: "m2", name: "Modul Zwei", wp: 500 },
  ],
  extras: [
    {
      key: "box",
      name: "Ladestation",
      text: "",
      price: { value: 100_000, ...basis },
    },
    { key: "check", name: "Prüfung", text: "", price: null },
  ],
};
const options = (changes: object = {}): PvOptions => {
  const result = parsePvOptions({ ...typed, ...changes }, TODAY);
  if ("errors" in result) throw new Error(JSON.stringify(result.errors));
  return result.value;
};
const errorsOf = (changes: object) => {
  const result = parsePvOptions({ ...typed, ...changes }, TODAY);
  return "errors" in result ? result.errors : {};
};
const plan: PvPlan = {
  ...EMPTY_PV_PLAN,
  situation: "house",
  areas: [{ ...newPvArea("area-1"), areaM2: 200 }],
  size: { kwp: 10, storageKwh: 10 },
};
const shown = (changes: object = {}) =>
  shownPvOptions("eigener", "Unser Planer", options(changes));
const wish = (own: PvPlan, extras: string[]): PvPlan => ({
  ...own,
  own: { ...own.own!, extras: extras.map((key) => ({ key, name: "" })) },
});

/** Invented: 1,000 per kWp and 500 per kWh, net. */
const table = [5, 10, 20].map((kw) =>
  [0, 10, 20].map((kwh) => [1000 * kw, 0, 500 * kwh, 0])
);
const parsed = parsePriceList({
  KW: [5, 10, 20],
  ST: [0, 10, 20],
  CONS: ["Ziegel"],
  stand: "2027-01-01",
  P: { Privat: { A: table }, Firma: { A: table } },
  C: { Privat: { A: [0] }, Firma: { A: [0] } },
});
if ("error" in parsed) throw new Error(parsed.error);
const { list } = parsed;

describe("parsePvOptions", () => {
  it("reads what people type", () => {
    const read = options({
      countries: ["AT", "DE", "XX"],
      regions: "8, de 88, 8010, 8",
      storage: { isOffered: true, sizes: [10, "5", "7,5"] },
    });
    expect(read.countries).toEqual(["AT", "DE"]);
    expect(read.regions).toEqual(["AT-8", "DE-88", "AT-8010"]);
    expect(writeRegions(read)).toBe("8, DE 88, 8010");
    expect(read.storage.sizes).toEqual([5, 7.5, 10]);
    expect(read.modules[0]).toEqual({ key: "m1", name: "Modul Eins", wp: 440 });
  });

  it("says which field is wrong", () => {
    expect(
      errorsOf({
        countries: [],
        regions: "Graz",
        modules: [{ key: "a", name: "", wp: 5 }],
        storage: { sizes: [5, ""] },
        prices: { show: "range", rangePercent: 0, vatPercent: "" },
      })
    ).toEqual({
      countries: expect.any(String),
      regions: "„Graz“ ist kein Anfang einer Postleitzahl.",
      "modules.0.name": expect.any(String),
      "modules.0.wp": expect.any(String),
      "storage.sizes": expect.any(String),
      "prices.rangePercent": expect.any(String),
      "prices.vatPercent": expect.any(String),
    });
  });

  it("wants source and date for every number of the company", () => {
    const assumptions = (purchaseCt: object) => ({
      assumptions: { ...typed.assumptions, purchaseCt },
    });
    expect(errorsOf(assumptions({ value: 30 }))).toHaveProperty([
      "assumptions.purchaseCt.source",
    ]);
    expect(
      errorsOf(assumptions({ value: 30, ...basis, asOf: "2027-02-01" }))
    ).toHaveProperty(["assumptions.purchaseCt.asOf"]);
    expect(errorsOf(assumptions({ value: 300, ...basis }))).toHaveProperty([
      "assumptions.purchaseCt",
    ]);
    expect(options(assumptions({ value: "30,5", ...basis }))).toMatchObject(
      assumptions({ value: 30.5, ...basis })
    );
  });

  it("reads what is stored, and only leaves out what is broken", () => {
    const stored = options();
    expect(readPvOptions(stored)).toEqual(stored);
    expect(readPvOptions({ ...stored, modules: [{ key: "x" }] })).toEqual({
      ...stored,
      modules: [],
    });
    expect(readPvOptions(null)).toEqual(STANDARD_PV_OPTIONS);
  });
});

describe("fitPlan", () => {
  it("gives visitors no price of an extra", () => {
    expect(JSON.stringify(shown())).not.toContain("100000");
  });

  it("only keeps what the company offers", () => {
    const own = fitPlan(
      {
        ...wish(newPlan(shown()), ["box", "fremd"]),
        areas: [{ ...newPvArea("area-1"), moduleWp: 900 }],
      },
      shown()
    );
    expect(own.own).toMatchObject({
      configurator: "eigener",
      name: "Unser Planer",
      module: { key: "m1", name: "Modul Eins" },
      extras: [{ key: "box", name: "Ladestation" }],
    });
    expect(own.areas[0].moduleWp).toBe(440);
  });

  it("leaves the plan of the standard one without additions", () => {
    expect(fitPlan({ ...plan, own: newPlan(shown()).own }, null)).toEqual(plan);
    expect(newPlan(null)).toBe(EMPTY_PV_PLAN);
  });

  it("survives being sent and stored", () => {
    const own = wish(fitPlan(plan, shown()), ["box"]);
    expect(parsePvPlan(JSON.parse(JSON.stringify(own)))).toEqual(own);
    expect(parsePvPlan(plan)).not.toHaveProperty("own");
  });

  it("knows postal codes of other countries", () => {
    const abroad = shown({ countries: ["DE"] });
    expect(fitPlan({ ...plan, postalCode: "01067" }, abroad).postalCode).toBe(
      "01067"
    );
    expect(fitPlan({ ...plan, postalCode: "8010" }, abroad).postalCode).toBe(
      ""
    );
  });

  it("takes the storage that comes closest", () => {
    const sizes = { storage: { isOffered: true, sizes: [5, 15] } };
    expect(sizeOf(fitPlan(plan, shown(sizes))).storageKwh).toBe(5);
    expect(
      sizeOf(fitPlan(plan, shown({ storage: { isOffered: false } }))).storageKwh
    ).toBe(0);
  });

  it("calculates with the assumptions of the company", () => {
    const own = fitPlan(
      { ...plan, consumptionKwh: 100_000 },
      shown({
        assumptions: {
          ...typed.assumptions,
          ownUsePercent: { value: 40, ...basis },
          yieldKwh: { value: 900, ...basis },
        },
      })
    );
    const { year } = evaluatePlan(own)!;
    expect(year.ownUse).toBeCloseTo(0.4);
    expect(year.production).toBeCloseTo(9000);
    expect(newPlan(shown()).purchaseCt).toBe(EMPTY_PV_PLAN.purchaseCt);
  });
});

describe("isInRegion", () => {
  const regions = { regions: ["AT-8", "DE-88"] };
  it("compares the beginning, in the right country", () => {
    const at = (postalCode: string, country?: "DE") =>
      isInRegion(regions, {
        postalCode,
        own: country && { ...newPlan(shown()).own!, country },
      });
    expect(at("8010")).toBe(true);
    expect(at("1010")).toBe(false);
    expect(at("80331", "DE")).toBe(false);
    expect(at("88131", "DE")).toBe(true);
    // Not known yet, so nothing is refused.
    expect(at("")).toBe(true);
  });
});

describe("prices", () => {
  const own = (extras: string[] = []) => wish(fitPlan(plan, shown()), extras);
  const show = (prices: object) =>
    options({ prices: { ...typed.prices, ...prices } });

  it("are shown exactly, as a range or not at all", () => {
    expect(ownGuidePrices(list, show({ show: "exact" }), own())).toMatchObject({
      status: "ok",
      prices: [{ from: 18_000, to: 18_000 }],
    });
    expect(
      ownGuidePrices(list, show({ show: "range", rangePercent: 20 }), own())
    ).toMatchObject({ prices: [{ from: 14_000, to: 22_000 }] });
    expect(ownGuidePrices(list, show({ show: "none" }), own())).toEqual({
      status: "personal",
      reason: "hidden",
    });
    expect(ownGuidePrices(null, show({ show: "exact" }), own())).toEqual({
      status: "personal",
      reason: "noPrices",
    });
  });

  it("contain the chosen extras and name the ones without a price", () => {
    expect(
      ownGuidePrices(
        list,
        show({ show: "exact", vatPercent: 0 }),
        own(["box", "check"])
      )
    ).toMatchObject({
      prices: [{ from: 16_000, to: 16_000 }],
      without: ["Prüfung"],
    });
  });

  it("are not named outside the region", () => {
    expect(
      ownGuidePrices(list, options({ regions: "8" }), {
        ...own(),
        postalCode: "1010",
      })
    ).toEqual({ status: "personal", reason: "region" });
  });

  it("are exact for the office", () => {
    const rows = officePriceRows(
      list,
      show({ show: "none" }),
      own(["box", "check"])
    );
    expect(rows[0][0]).toBe("Preis laut Ihrer Liste, A");
    expect(rows[0][1]).toMatch(/16\.000.*netto.*19\.200.*inkl\. USt/);
    expect(rows[1]).toEqual(["Nicht im Preis enthalten", "Prüfung"]);
    expect(officePriceRows(null, null, plan)).toEqual([]);
  });
});
