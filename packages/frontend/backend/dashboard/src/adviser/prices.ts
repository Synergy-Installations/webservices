/**
 * Energy prices the Berater calculates with. They change, so the office can
 * set them in the settings (switch „Berater“); as long as nobody did, the
 * published averages below count. Pure.
 */
import { isDayKey, isObject, readNumber, readText } from "../platform/inputs";
import type { Provenance } from "../platform/provenance";
import { assumption, type Basis, CHECKED_ON } from "./values";

export const PRICE_KEYS = [
  "electricityCt",
  "gasCt",
  "oilCt",
  "pelletsCt",
  "districtCt",
  "feedInCt",
] as const;
export type PriceKey = (typeof PRICE_KEYS)[number];

export interface PriceValue extends Provenance {
  value: number;
  url?: string;
}

/** Cent per kWh, oil per litre, pellets per kilogram, all with taxes. */
export const STANDARD_PRICES: Record<PriceKey, PriceValue> = {
  electricityCt: {
    value: 32.6,
    source:
      "Eurostat, nrg_pc_204: Haushaltsstrom Österreich mit Steuern, 1. Halbjahr 2026",
    url: "https://ec.europa.eu/eurostat/databrowser/view/nrg_pc_204/default/table",
    assumed: false,
    asOf: "2026-10-19",
  },
  gasCt: {
    value: 12.4,
    source:
      "Eurostat, nrg_pc_202: Haushaltsgas Österreich mit Steuern, 1. Halbjahr 2026",
    url: "https://ec.europa.eu/eurostat/databrowser/view/nrg_pc_202/default/table",
    assumed: false,
    asOf: "2026-10-19",
  },
  oilCt: {
    value: 158,
    source:
      "Ölbulletin der EU-Kommission für Österreich, Woche vom 21.12.2026 (über fuel-prices.eu)",
    url: "https://www.fuel-prices.eu/heating-oil/austria/de/",
    assumed: false,
    asOf: "2026-12-21",
  },
  pelletsCt: {
    value: 44.6,
    source:
      "proPellets Austria, lose Pellets bei 6 Tonnen, Stichtag 01.12.2026 (über finfo.at)",
    url: "https://www.finfo.at/ratgeber/pelletspreis/",
    assumed: false,
    asOf: "2026-12-01",
  },
  districtCt: {
    value: 14,
    source: "SYNERGIE",
    assumed: true,
    asOf: CHECKED_ON,
  },
  feedInCt: {
    value: 7,
    source: "SYNERGIE",
    assumed: true,
    asOf: CHECKED_ON,
  },
};

/** Prices as they were when an estimate was made; stored with the Anfrage. */
export type AdviserPrices = Record<PriceKey, PriceValue>;

/** „15.01.2027“ from the settings as "2027-01-15", else null. */
export function priceDay(text: unknown): string | null {
  const [, day, month, year] =
    /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(readText(text)) ?? [];
  const key = `${year}-${month?.padStart(2, "0")}-${day?.padStart(2, "0")}`;
  return isDayKey(key) ? key : null;
}

const isPrice = (value: number | null): value is number =>
  value !== null && value >= 0 && value <= 1000;

/** The prices of the settings; the ones nobody changed keep their source. */
export function pricesFrom(config: unknown): AdviserPrices {
  const raw = isObject(config) ? config : {};
  const source = readText(raw.priceSource);
  const asOf = priceDay(raw.priceDay);
  return Object.fromEntries(
    PRICE_KEYS.map((key) => {
      const standard = STANDARD_PRICES[key];
      const value = readNumber(raw[key]);
      if (!isPrice(value) || value === standard.value) return [key, standard];
      return [
        key,
        {
          value,
          source: source || "SYNERGIE",
          // Without a source it is only a number somebody typed.
          assumed: !source,
          asOf: asOf ?? CHECKED_ON,
        },
      ];
    })
  ) as AdviserPrices;
}

/** Prices stored with an Anfrage; whatever is unreadable is the standard. */
export function parsePrices(input: unknown): AdviserPrices {
  const raw = isObject(input) ? input : {};
  return Object.fromEntries(
    PRICE_KEYS.map((key) => {
      const price = isObject(raw[key]) ? raw[key] : {};
      const value = readNumber(price.value);
      const source = readText(price.source);
      if (!isPrice(value) || !source || !isDayKey(price.asOf)) {
        return [key, STANDARD_PRICES[key]];
      }
      return [
        key,
        {
          value,
          source: source.slice(0, 200),
          assumed: price.assumed !== false,
          asOf: price.asOf,
          ...(value === STANDARD_PRICES[key].value && STANDARD_PRICES[key].url
            ? { url: STANDARD_PRICES[key].url }
            : {}),
        },
      ];
    })
  ) as AdviserPrices;
}

export const priceBasis = (prices: AdviserPrices, key: PriceKey): Basis => {
  const { value, source, url, assumed, asOf } = prices[key];
  return { key: `price.${key}`, values: { value }, source, url, assumed, asOf };
};

/** Tariffs differ: every yearly amount is shown this much lower and higher. */
export const PRICE_SPREAD = 0.1;
export const priceSpreadBasis = assumption("priceSpread", {
  percent: PRICE_SPREAD * 100,
});
