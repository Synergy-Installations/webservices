/**
 * Guide values and assumptions for a tariff that follows the exchange, all
 * in this file. Advantage = share that can be shifted x yearly use x price
 * difference - fixed costs.
 */
import { assumption, type Basis, CHECKED_ON, type Range } from "./values";

/** Part of the yearly use that can wait for cheap hours. */
export const SHIFTABLE = {
  big: { from: 0.3, to: 0.6 },
  appliances: { from: 0.1, to: 0.22 },
  little: { from: 0, to: 0.05 },
} as const satisfies Record<string, Range>;

const percent = ({ from, to }: Range) => ({ from: from * 100, to: to * 100 });

export const shiftableBasis = (choice: keyof typeof SHIFTABLE): Basis => {
  const values = percent(SHIFTABLE[choice]);
  // Dryer 10 %, dishwasher 7.5 % and washing machine 4.5 % of the power use.
  return choice === "appliances"
    ? {
        key: "shiftable.appliances",
        values,
        source:
          "Oberer Wert: OÖ Energiesparverband, Broschüre Sanierung (Trockner, Geschirrspüler und Waschmaschine zusammen)",
        url: "https://www.energiesparverband.at/fileadmin/esv/Broschueren/Sanierung.pdf",
        assumed: false,
        asOf: CHECKED_ON,
      }
    : assumption(`shiftable.${choice}`, values);
};

/**
 * Cent saved per shifted kWh. klimaaktiv: 50 to 180 euro a year for an
 * electric car with 3,600 kWh.
 */
export const PRICE_GAP_CT: Range = { from: 1.4, to: 5 };
export const priceGapBasis: Basis = {
  key: "priceGap",
  values: { ...PRICE_GAP_CT },
  source:
    "klimaaktiv: Wann sich dynamische Stromtarife lohnen (E-Auto, 3.600 kWh)",
  url: "https://www.klimaaktiv.at/private/alltag-mal-anders/erneuerbarer-strom/strom-smart-nutzen-wann-sich-dynamische-stromtarife-lohnen",
  assumed: false,
  asOf: CHECKED_ON,
};

/**
 * Cent per kWh by which the dearest seven days in a row were above the mean
 * of their year: 2025 +7.1, 2024 +10.4, 2026 +23.6 (3 to 9 December).
 */
export const BAD_WEEK_CT: Range = { from: 7, to: 24 };
/** Taxes on top of the price at the exchange. */
export const VAT = 1.2;
export const badWeekBasis: Basis = {
  key: "badWeek",
  values: { ...BAD_WEEK_CT },
  source:
    "Strombörse, Day-ahead Österreich 2024 bis 2026 (api.awattar.at), eigene Auswertung",
  url: "https://www.awattar.at/services/api",
  assumed: false,
  asOf: CHECKED_ON,
};

export const yearlyFeeBasis = (fee: number): Basis =>
  assumption("yearlyFee", { value: fee });
/** Euro per year on top, e.g. a monthly fee; the office can set it. */
export const DEFAULT_YEARLY_FEE = 24;

export const smartMeterBasis: Basis = {
  key: "smartMeter",
  source: "klimaaktiv: Wann sich dynamische Stromtarife lohnen",
  url: priceGapBasis.url,
  assumed: false,
  asOf: CHECKED_ON,
};
