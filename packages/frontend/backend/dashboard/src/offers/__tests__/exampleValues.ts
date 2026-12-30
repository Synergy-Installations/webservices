import type { PricedArticle } from "../calculation";
import type { CalculationValues, ValueSection } from "../calculationValues";
import { EMPTY_VALUES, VALUE_SECTION_KEYS } from "../calculationValues";

/** Invented, round numbers: nothing here is a price of SYNERGIE. */
export const TODAY = "2027-03-01";

const list = { source: "Beispielliste", assumed: false, asOf: "2027-01-15" };

export const EXAMPLE_VALUES: CalculationValues = {
  ...EMPTY_VALUES,
  labour: {
    basis: "size",
    tiers: [
      { belowKwp: 10, cents: 100_00 },
      { belowKwp: 30, cents: 80_00 },
      { belowKwp: null, cents: 60_00 },
    ],
    roofs: { tile: 90_00, trapezoid: 70_00 },
  },
  surcharges: {
    boundaryKwp: 100,
    steps: [
      { belowMetres: 10, factor: 1 },
      { belowMetres: 20, factor: 1.5 },
    ],
    small: { cableDown: 4_00, steepRoof: 5_00 },
    large: { cableDown: 3_00 },
  },
  running: {
    electrical: 1000_00,
    km: 1_00,
    storage: 2_00,
    management: 10_00,
    night: 50_00,
  },
  margins: {
    private: {
      material: 20,
      labour: 25,
      transport: 10,
      organisation: 10,
      smallParts: 20,
    },
    company: { material: 10 },
  },
  check: { hourCents: 40_00, reservePercent: 20 },
  partner: {
    scopes: { roof: 50_00 },
    extras: [
      { label: "Transport", cents: 5_00, per: "kwp" },
      { label: "Ohne Kabelbefestigung", cents: -2_00, per: "kwp" },
      { label: "Anreise", cents: 100_00, per: "flat" },
    ],
  },
  provenance: Object.fromEntries(
    VALUE_SECTION_KEYS.map((key: ValueSection) => [key, list])
  ),
};

const article = (
  id: string,
  rest: Pick<PricedArticle, "name" | "goodsGroup" | "group" | "unit">,
  cents: number | null
): PricedArticle => ({
  _id: id.repeat(24),
  number: "",
  usableKwh: null,
  roofTypes: [],
  active: true,
  price: cents === null ? null : { ...list, cents },
  ...rest,
});

export const MODULE = article(
  "a",
  {
    name: "Mustermodul 400 W",
    goodsGroup: "modules",
    group: "material",
    unit: "piece",
  },
  100_00
);
export const INVERTER = article(
  "b",
  {
    name: "Musterwechselrichter 10",
    goodsGroup: "inverters",
    group: "material",
    unit: "piece",
  },
  1200_00
);
export const CABLES = article(
  "c",
  {
    name: "Kabel und Stecker",
    goodsGroup: "cables",
    group: "smallParts",
    unit: "kwp",
  },
  10_00
);
export const NO_PRICE = article(
  "d",
  {
    name: "Musterspeicher 10",
    goodsGroup: "storage",
    group: "material",
    unit: "piece",
  },
  null
);
export const EXAMPLE_ARTICLES = [CABLES, INVERTER, MODULE, NO_PRICE];
