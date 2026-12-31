/**
 * Prices for the PV-Konfigurator. The price list is uploaded in the dashboard
 * and stays on the server (db/models/pvPriceList.ts); it is never part of the
 * code. The website only gets a rounded range per system, as a non-binding
 * guide: the exact price is part of the personal offer.
 */
import { activeAreas, areaKwp, interpolate, sizeOf } from "./energy";
import {
  clamp,
  customerTypeOf,
  PvArea,
  PvCovering,
  PvCustomerType,
  PvPlan,
} from "./plan";

/**
 * The price list as the calculation sheet exports it. All prices are net.
 * `P[customer][system][KW index][ST index]` = [modules and mounting,
 * technology, battery, planning]; `C` = surcharge per kWp by kind of roof, in
 * the order of `CONS`.
 */
export interface PvPriceList {
  KW: number[];
  ST: number[];
  CONS: string[];
  P: Record<PriceGroup, Record<string, number[][][]>>;
  C: Record<PriceGroup, Record<string, number[]>>;
  /** Date of the prices, "YYYY-MM-DD". */
  stand: string;
}

type PriceGroup = "Privat" | "Firma";
const PRICE_GROUPS: Record<PvCustomerType, PriceGroup> = {
  private: "Privat",
  company: "Firma",
};
const PRICE_PARTS = 4;
const VAT = 0.2;

/** The range around the calculated price, and its steps in euro. */
export const PRICE_RANGE = 0.1;
export const PRICE_STEP = 500;

/** Names of the roofs in the price list. */
const COVERING_NAMES: Record<PvCovering, string> = {
  tiles: "Ziegel",
  trapezoid: "Trapezdach",
  seam: "Blechfalz",
  corrugated: "Welleternit",
  slate: "Eternitschindel",
  bitumen: "Flachdach Süd",
};

const FLAT_SOUTH = "Flachdach Süd";
const FLAT_EAST_WEST = "Flachdach Ost-West";
const GROUND = "Freifläche aufgeständert mit Beschwerung";
const FLAT_NAMES = [FLAT_SOUTH, FLAT_EAST_WEST, GROUND];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNumbers = (value: unknown, length?: number): value is number[] =>
  Array.isArray(value) &&
  (length === undefined || value.length === length) &&
  value.every((n) => typeof n === "number" && Number.isFinite(n));

const isRising = (values: readonly number[]): boolean =>
  values.every((value, i) => i === 0 || value > values[i - 1]);

/**
 * Checks an uploaded price list. Everything must fit together, so that a
 * broken file can never end up as a wrong price on the website. The error is
 * German, for whoever uploads the file.
 */
export function parsePriceList(
  input: unknown
): { list: PvPriceList } | { error: string } {
  if (!isRecord(input)) return { error: "Das ist keine Preisdatei." };
  const { KW, ST, CONS, P, C, stand } = input;

  if (!isNumbers(KW) || KW.length < 2 || KW[0] < 0 || !isRising(KW)) {
    return { error: "Die Leistungsstufen (KW) fehlen oder sind falsch." };
  }
  if (!isNumbers(ST) || ST.length < 2 || ST[0] < 0 || !isRising(ST)) {
    return { error: "Die Speicherstufen (ST) fehlen oder sind falsch." };
  }
  if (
    !Array.isArray(CONS) ||
    CONS.length === 0 ||
    !CONS.every((name) => typeof name === "string" && name.trim())
  ) {
    return { error: "Die Dacharten (CONS) fehlen." };
  }
  if (
    typeof stand !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(stand) ||
    Number.isNaN(Date.parse(stand))
  ) {
    return { error: "Das Datum der Preise (stand) fehlt." };
  }
  if (!isRecord(P) || !isRecord(C)) return { error: "Die Preise fehlen." };

  const systems = isRecord(P.Privat) ? Object.keys(P.Privat) : [];
  if (systems.length === 0) return { error: "Die Systeme fehlen." };

  const list: PvPriceList = {
    KW,
    ST,
    CONS,
    stand,
    P: { Privat: {}, Firma: {} },
    C: { Privat: {}, Firma: {} },
  };
  for (const group of ["Privat", "Firma"] as const) {
    const prices = P[group];
    const surcharges = C[group];
    if (!isRecord(prices) || !isRecord(surcharges)) {
      return { error: `Die Preise für „${group}“ fehlen.` };
    }
    for (const system of systems) {
      const table = prices[system];
      const complete =
        Array.isArray(table) &&
        table.length === KW.length &&
        table.every(
          (row) =>
            Array.isArray(row) &&
            row.length === ST.length &&
            row.every(
              (parts) =>
                isNumbers(parts, PRICE_PARTS) && parts.every((n) => n >= 0)
            )
        );
      const surcharge = surcharges[system];
      if (!complete || !isNumbers(surcharge, CONS.length)) {
        return {
          error: `Die Preise für „${system}“ (${group}) sind unvollständig.`,
        };
      }
      list.P[group][system] = table;
      list.C[group][system] = surcharge;
    }
  }
  return { list };
}

/** Every name a price list has to have. */
export const ROOF_NAMES = Array.from(
  new Set([...Object.values(COVERING_NAMES), ...FLAT_NAMES])
);
const named = (names: readonly string[]) =>
  names.map((name) => `„${name}“`).join(", ");

/**
 * For a list somebody uploads: also every kind of roof by the name the
 * PV-Konfigurator looks for, and storage from 0. Otherwise it would leave out
 * a surcharge, or count a battery nobody chose. A list that is stored already
 * stays readable (parsePriceList).
 */
export function checkPriceList(
  input: unknown
): { list: PvPriceList } | { error: string } {
  const result = parsePriceList(input);
  if ("error" in result) return result;
  const { CONS, ST } = result.list;
  if (ST[0] !== 0) {
    return { error: "Die Speicherstufen (ST) müssen bei 0 beginnen." };
  }
  const missing = ROOF_NAMES.filter((name) => !CONS.includes(name));
  const unknown = CONS.filter((name) => !ROOF_NAMES.includes(name));
  const twice = CONS.filter((name, index) => CONS.indexOf(name) !== index);
  const problems = [
    unknown.length ? `Unbekannt: ${named(unknown)}.` : "",
    missing.length ? `Es fehlen: ${named(missing)}.` : "",
    twice.length ? `Doppelt: ${named(twice)}.` : "",
  ].filter(Boolean);
  return problems.length
    ? { error: `Die Dacharten (CONS) passen nicht. ${problems.join(" ")}` }
    : result;
}

/** What the dashboard shows about the stored list; no prices. */
export interface PvPriceListInfo {
  stand: string;
  systems: string[];
  maxKwp: number;
  maxStorageKwh: number;
}

export const describePriceList = (list: PvPriceList): PvPriceListInfo => ({
  stand: list.stand,
  systems: Object.keys(list.P.Privat),
  maxKwp: list.KW[list.KW.length - 1],
  maxStorageKwh: list.ST[list.ST.length - 1],
});

/** The largest active area decides on the kind of roof. */
function mainArea(plan: PvPlan): PvArea | null {
  return (
    activeAreas(plan)
      .slice()
      .sort((a, b) => areaKwp(b) - areaKwp(a))[0] ?? null
  );
}

/** Name of the roof in the price list; null = only with a personal offer. */
function roofName(area: PvArea): string | null {
  switch (area.mount) {
    case "pitched":
      return COVERING_NAMES[area.covering ?? "tiles"];
    case "flat":
      return Math.abs(area.azimuth) > 45 ? FLAT_EAST_WEST : FLAT_SOUTH;
    case "ground":
      return GROUND;
    default:
      return null;
  }
}

/** The four net price parts of one system. */
export function netPriceParts(
  list: PvPriceList,
  customer: PvCustomerType,
  system: string,
  size: { kwp: number; storageKwh: number },
  roof: string
): number[] {
  const group = PRICE_GROUPS[customer];
  const table = list.P[group][system];
  const storage = clamp(
    size.storageKwh,
    list.ST[0],
    list.ST[list.ST.length - 1]
  );
  const parts = Array.from({ length: PRICE_PARTS }, (_, part) =>
    Math.max(
      0,
      interpolate(
        list.KW,
        table.map((row) =>
          interpolate(
            list.ST,
            row.map((cell) => cell[part]),
            storage
          )
        ),
        size.kwp
      )
    )
  );
  const surcharge =
    (list.C[group][system][list.CONS.indexOf(roof)] ?? 0) * size.kwp;
  parts[0] = Math.max(0, parts[0] + surcharge);
  return parts;
}

export interface PvGuidePrice {
  system: string;
  /** Euro, rounded; including VAT for private customers, else net. */
  from: number;
  to: number;
}

export type PvGuidePrices =
  | {
      status: "ok";
      customerType: PvCustomerType;
      /** From the cheapest to the most expensive system. */
      prices: PvGuidePrice[];
      stand: string;
      /** Extras somebody chose that have no price yet. */
      without?: string[];
    }
  /** No list stored, or the system is planned in person. */
  | {
      status: "personal";
      reason: "noPrices" | "size" | "roof" | "noArea" | "hidden" | "region";
    };

/** How a company shows prices; without them they are as on synergie.cc. */
export interface PriceTerms {
  /** Part above and below the calculated price; 0 = exactly this one. */
  range: number;
  /** Steps in euro. */
  step: number;
  /** Part of the net price. */
  vat: number;
  /** Net price of the chosen extras in whole cents. */
  extrasCents: number;
}

export const STANDARD_TERMS: PriceTerms = {
  range: PRICE_RANGE,
  step: PRICE_STEP,
  vat: VAT,
  extrasCents: 0,
};

/** The price of one system as the office sees it: exact, not a range. */
export interface PvExactPrice {
  system: string;
  net: number;
  /** What the customer pays: including VAT for private customers. */
  total: number;
}

export function exactPrices(
  list: PvPriceList,
  plan: PvPlan,
  { vat, extrasCents }: PriceTerms = STANDARD_TERMS
): PvExactPrice[] | null {
  const area = mainArea(plan);
  const roof = area && roofName(area);
  const size = sizeOf(plan);
  const { maxKwp, maxStorageKwh, systems } = describePriceList(list);
  if (!roof || size.kwp > maxKwp || size.storageKwh > maxStorageKwh) {
    return null;
  }
  const customer = customerTypeOf(plan);
  return systems
    .map((system) => {
      const net = netPriceParts(list, customer, system, size, roof).reduce(
        (sum, part) => sum + part,
        extrasCents / 100
      );
      return {
        system,
        net,
        total: customer === "private" ? net * (1 + vat) : net,
      };
    })
    .sort((a, b) => a.net - b.net);
}

/** The ranges for the website. */
export function guidePrices(
  list: PvPriceList | null,
  plan: PvPlan,
  terms: PriceTerms = STANDARD_TERMS
): PvGuidePrices {
  const { range, step } = terms;
  const area = mainArea(plan);
  if (!area) return { status: "personal", reason: "noArea" };
  if (!roofName(area)) return { status: "personal", reason: "roof" };
  if (!list) return { status: "personal", reason: "noPrices" };
  const exact = exactPrices(list, plan, terms);
  if (!exact) return { status: "personal", reason: "size" };
  return {
    status: "ok",
    customerType: customerTypeOf(plan),
    stand: list.stand,
    prices: exact.map(({ system, total }) => ({
      system,
      ...(range
        ? {
            from: Math.floor((total * (1 - range)) / step) * step,
            to: Math.ceil((total * (1 + range)) / step) * step,
          }
        : { from: Math.round(total), to: Math.round(total) }),
    })),
  };
}
