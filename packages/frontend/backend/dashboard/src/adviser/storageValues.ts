/** Guide values and assumptions for a storage added later, all here. */
import { assumption, type Basis, CHECKED_ON, type Range } from "./values";

/** Usable kWh of storage per kWp and per 1,000 kWh of yearly use. */
export const STORAGE_PER_UNIT: Range = { from: 1, to: 1.5 };
/** Below this many kWp per 1,000 kWh there is hardly any surplus to store. */
export const MIN_KWP_PER_MWH = 0.5;
export const storageSizeBasis: Basis = {
  key: "storageSize",
  values: { ...STORAGE_PER_UNIT },
  source:
    "HTW Berlin, Orth: Empfehlungen zur Auslegung von Solarstromspeichern, 2022",
  url: "https://solar.htw-berlin.de/wp-content/uploads/ORTH-2022-Empfehlungen-zur-Auslegung-von-Solarstromspeichern.pdf",
  assumed: false,
  asOf: "2022-06-01",
};

/** The average household E-Control compares prices with. */
export const DEFAULT_POWER_USE = 3500;
export const defaultPowerUseBasis: Basis = {
  key: "defaultPowerUse",
  values: { value: DEFAULT_POWER_USE },
  source:
    "E-Control, Strompreismonitor: österreichischer Durchschnittshaushalt",
  url: "https://www.e-control.at/documents/d/guest/preismonitor_nov_26-cleaned-pdf",
  assumed: false,
  asOf: "2026-11-01",
};

export const DEFAULT_KWP = 5;

/** Years in the middle of each answer; modules lose half a percent a year. */
export const PV_AGE_YEARS = { new: 2, middle: 8, old: 16 } as const;
/** Part of the yearly use that happens in the evening instead. */
export const EVENING_SHARE = { home: 0, mixed: 0.1, away: 0.25 } as const;

/** The hour-by-hour model of the PV-Konfigurator (pvConfigurator/energy). */
/** The model is simple: the result counts this much less or more. */
export const MODEL_SPREAD = 0.15;
export const storageModelBasis = assumption("storageModel", {
  percent: MODEL_SPREAD * 100,
});

export const MAX_KWP = 30;
export const MAX_POWER_USE = 20000;
