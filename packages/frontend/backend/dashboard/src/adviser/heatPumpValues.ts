/**
 * Guide values and assumptions for the heat pump, all in this file. „Heat“
 * is the heat for the rooms; hot water is only in it if the typed yearly use
 * includes it.
 */
import type { Fuel } from "./questions";
import type { AdviserBuilding } from "./topics";
import { assumption, type Basis, CHECKED_ON, type Range } from "./values";

const TYPOLOGY = {
  source:
    "Österreichische Energieagentur: Eine Typologie österreichischer Wohngebäude, 2014",
  url: "https://episcope.eu/fileadmin/tabula/public/docs/brochure/AT_TABULA_TypologyBrochure_AEA.pdf",
  assumed: false,
  asOf: "2014-06-01",
};

/** kWh per m² gross floor area and year. */
interface BuildingAge {
  /** Last year of this age class. */
  until: number;
  /** Usual range of detached houses as built. */
  asBuilt: Range;
  /** The model house after a very good and after a standard renovation. */
  renovated: Record<"house" | "row" | "apartments", Range> | null;
}

export const BUILDING_AGES: readonly BuildingAge[] = [
  {
    until: 1918,
    asBuilt: { from: 180, to: 300 },
    renovated: {
      house: { from: 48, to: 65 },
      row: { from: 38, to: 53 },
      apartments: { from: 35, to: 41 },
    },
  },
  {
    until: 1944,
    asBuilt: { from: 200, to: 370 },
    renovated: {
      house: { from: 47, to: 57 },
      row: { from: 40, to: 53 },
      apartments: { from: 40, to: 59 },
    },
  },
  {
    until: 1959,
    asBuilt: { from: 160, to: 380 },
    renovated: {
      house: { from: 39, to: 60 },
      row: { from: 50, to: 70 },
      apartments: { from: 40, to: 51 },
    },
  },
  {
    until: 1979,
    asBuilt: { from: 145, to: 280 },
    renovated: {
      house: { from: 51, to: 69 },
      row: { from: 34, to: 37 },
      apartments: { from: 34, to: 51 },
    },
  },
  {
    until: 1989,
    asBuilt: { from: 100, to: 190 },
    renovated: {
      house: { from: 44, to: 67 },
      row: { from: 48, to: 66 },
      apartments: { from: 40, to: 54 },
    },
  },
  {
    until: 1999,
    asBuilt: { from: 80, to: 130 },
    renovated: {
      house: { from: 48, to: 69 },
      row: { from: 48, to: 70 },
      apartments: { from: 39, to: 50 },
    },
  },
  { until: 2020, asBuilt: { from: 10, to: 100 }, renovated: null },
  { until: Infinity, asBuilt: { from: 10, to: 50 }, renovated: null },
];

export const buildingAgeOf = (year: number): BuildingAge =>
  BUILDING_AGES.find(({ until }) => year <= until) as BuildingAge;

export const typologyBasis: Basis = { key: "typology", ...TYPOLOGY };

/** Houses with shared walls lose less: the lower half of the range. */
export const sharedWallsBasis = assumption("sharedWalls");

/** Gross floor area per m² living area (walls, stairs). */
export const GROSS_PER_LIVING_AREA = 1.25;
export const grossAreaBasis = assumption("grossArea", {
  percent: (GROSS_PER_LIVING_AREA - 1) * 100,
});

/** People in badly insulated houses heat less than calculated. */
export const REAL_USE = 0.7;
export const realUseBasis: Basis = {
  key: "realUse",
  values: { percent: 30 },
  source:
    "Sunikka-Blank und Galvin: Introducing the prebound effect, Building Research & Information 40 (2012)",
  url: "https://doi.org/10.1080/09613218.2012.690952",
  assumed: false,
  asOf: "2012-06-01",
};

/** Used if the visitor does not know it. */
export const DEFAULT_YEAR = 1970;
export const DEFAULT_LIVING_AREA: Record<
  Exclude<AdviserBuilding, "business">,
  number
> = { house: 130, row: 110, apartments: 75 };

/** kWh in one unit: a litre of oil, a kilogram of pellets. */
export const ENERGY_CONTENT: Record<Fuel, number> = {
  gas: 1,
  oil: 10,
  wood: 4.9,
  electric: 1,
  district: 1,
};
export const energyContentBasis = (fuel: "oil" | "wood"): Basis => ({
  key: `energyContent.${fuel}`,
  values: { value: ENERGY_CONTENT[fuel] },
  source: "OÖ Energiesparverband, gerundete Heizwerte (über finfo.at)",
  url: "https://www.finfo.at/ratgeber/pelletspreis/",
  assumed: false,
  asOf: CHECKED_ON,
});

/** Part of the fuel that becomes heat in the rooms. */
export const EFFICIENCY: Record<Fuel, Range> = {
  gas: { from: 0.75, to: 0.92 },
  oil: { from: 0.75, to: 0.92 },
  wood: { from: 0.75, to: 0.92 },
  electric: { from: 0.9, to: 1 },
  district: { from: 0.9, to: 1 },
};
export const efficiencyBasis = (fuel: Fuel): Basis =>
  assumption("efficiency", {
    from: EFFICIENCY[fuel].from * 100,
    to: EFFICIENCY[fuel].to * 100,
  });

/**
 * Heat per kWh of power over a year. Measured 2024 in lived-in older houses:
 * 2.6 to 4.9 with air heat pumps, 3.4 on average. Which half belongs to
 * which kind of heating is our assumption.
 */
export const YEARLY_FACTOR: Record<"floor" | "radiators", Range> = {
  floor: { from: 3.4, to: 4.9 },
  radiators: { from: 2.6, to: 3.4 },
};
export const yearlyFactorBasis: Basis = {
  key: "yearlyFactor",
  values: { from: 2.6, to: 4.9, mean: 3.4 },
  source:
    "Fraunhofer ISE, Feldtest „WP-QS im Bestand“: 49 Außenluft-Wärmepumpen, Jahr 2024",
  url: "https://www.ise.fraunhofer.de/de/forschungsprojekte/wp-qs-im-bestand.html",
  assumed: false,
  asOf: "2024-12-31",
};
export const factorHalfBasis = (emission: "floor" | "radiators"): Basis =>
  assumption(`factorHalf.${emission}`, { ...YEARLY_FACTOR[emission] });

/**
 * Yearly heat divided by these hours gives the heating load. From the rule
 * „je kW Heizlast rund 400 kg Pellets im Jahr“ (400 kg x 4.9 kWh/kg x 75 to
 * 92 % = 1,470 to 1,800 hours).
 */
export const FULL_LOAD_HOURS: Range = { from: 1500, to: 1800 };
export const fullLoadBasis: Basis = {
  key: "fullLoad",
  values: { ...FULL_LOAD_HOURS },
  source:
    "Abgeleitet aus der Faustregel des OÖ Energiesparverbands: je kW Heizlast rund 400 kg Pellets im Jahr (über finfo.at)",
  url: "https://www.finfo.at/ratgeber/pelletspreis/",
  assumed: false,
  asOf: CHECKED_ON,
};

/** From here on we recommend to look at the insulation first. */
export const HIGH_DEMAND_PER_M2 = 120;
/** Bigger houses need a real calculation. */
export const MAX_LOAD_KW = 25;

export const suitabilityBasis: Basis = {
  key: "suitability",
  source: "klimaaktiv: Wärmepumpe",
  url: "https://www.klimaaktiv.at/private/zukunftsfittes-haus/heizung-tauschen/waermepumpe",
  assumed: false,
  asOf: CHECKED_ON,
};
