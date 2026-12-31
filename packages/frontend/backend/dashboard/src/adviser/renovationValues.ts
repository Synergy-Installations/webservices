/**
 * Guide values and assumptions for renovating, all in this file. The heat
 * demand of houses by age is in heatPumpValues.ts (BUILDING_AGES).
 */
import { type Basis, assumption, CHECKED_ON, type Range } from "./values";

export const ENVELOPE_MEASURES = [
  "roof",
  "cellar",
  "windows",
  "walls",
] as const;
export type EnvelopeMeasure = (typeof ENVELOPE_MEASURES)[number];

/** Heating energy saved per part of the house, in percent. */
export const SAVINGS: Record<EnvelopeMeasure, Range> = {
  roof: { from: 10, to: 20 },
  walls: { from: 20, to: 35 },
  cellar: { from: 5, to: 10 },
  windows: { from: 5, to: 10 },
};
export const savingsBasis: Basis = {
  key: "savings",
  source:
    "Die Umweltberatung und klimaaktiv: Dämmstoffe richtig eingesetzt, 2022, Tabelle 1",
  url: "https://www.umweltberatung.at/download/?id=daemmstoffe_1092-bmk-klimaaktiv.pdf",
  assumed: false,
  asOf: "2022-06-01",
};

/** First the envelope, then the heating. */
export const orderBasis: Basis = {
  key: "order",
  source: "klimaaktiv: Sanierung im Mehrparteienhaus",
  url: "https://www.klimaaktiv.at/private/zukunftsfittes-haus/sanieren/wohnbau-mehrgeschoss",
  assumed: false,
  asOf: CHECKED_ON,
};

/**
 * Order inside the envelope by what the visitor wants. Windows always come
 * before (or with) the walls, so that the insulation fits to the new frames.
 */
export const MEASURE_ORDER = {
  costs: ["roof", "cellar", "windows", "walls"],
  comfort: ["windows", "walls", "roof", "cellar"],
  heating: ["roof", "windows", "walls", "cellar"],
} as const satisfies Record<string, readonly EnvelopeMeasure[]>;
export const innerOrderBasis = assumption("innerOrder");
