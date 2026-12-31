/**
 * The plan of the PV-Konfigurator: what a visitor enters about the building,
 * the power use, the roof and the size of the system. Pure data and helpers,
 * no React and no database.
 *
 * The same object is kept in the browser while planning, sent along with an
 * Anfrage and stored there (form type "pv-configurator", `selected.pvPlan`).
 * Whatever comes back from outside goes through `parsePvPlan`.
 */

export const PV_SITUATIONS = [
  "house",
  "apartment",
  "property",
  "business",
  "farm",
  "other",
] as const;
export type PvSituation = (typeof PV_SITUATIONS)[number];

export const PV_HEATINGS = [
  "none",
  "heatPump",
  "heatPumpPlanned",
  "electric",
] as const;
/** "none" = gas, oil, wood, district heating: no power needed for heating. */
export type PvHeating = (typeof PV_HEATINGS)[number];

export const PV_E_CARS = ["no", "yes", "planned"] as const;
export type PvECar = (typeof PV_E_CARS)[number];

export const PV_MOUNTS = [
  "pitched",
  "flat",
  "facade",
  "ground",
  "balcony",
] as const;
export type PvMount = (typeof PV_MOUNTS)[number];

export const PV_COVERINGS = [
  "tiles",
  "trapezoid",
  "seam",
  "corrugated",
  "slate",
  "bitumen",
] as const;
export type PvCovering = (typeof PV_COVERINGS)[number];

export const PV_CUSTOMER_TYPES = ["private", "company"] as const;
export type PvCustomerType = (typeof PV_CUSTOMER_TYPES)[number];

/** [latitude, longitude] in degrees. */
export type LatLng = [number, number];

export interface PvArea {
  id: string;
  mount: PvMount;
  /** Only for a pitched roof, else null. */
  covering: PvCovering | null;
  mode: "area" | "modules";
  /** Measured from above, as on the aerial photo. */
  areaM2: number;
  moduleCount: number;
  moduleWp: number;
  /** Where the modules face: 0 = south, 90 = west, -90 = east, 180 = north. */
  azimuth: number;
  /** Degrees from flat (0) to upright (90). */
  tilt: number;
  /** Months without yield, 0 = January (snow on the roof, for example). */
  offMonths: number[];
  active: boolean;
  /** Corners drawn on the aerial photo; empty when only numbers were typed. */
  polygon: LatLng[];
}

export interface PvSize {
  kwp: number;
  storageKwh: number;
}

/**
 * Where the customers of a company live, with the digits of a postal code
 * there. The aerial photo and the search by postal code know Austria only.
 */
export const PV_COUNTRIES = {
  AT: 4,
  DE: 5,
  CH: 4,
  LI: 4,
  IT: 5,
  SI: 4,
  HU: 4,
  SK: 5,
  CZ: 5,
} as const;
export type PvCountry = keyof typeof PV_COUNTRIES;
export const PV_COUNTRY_KEYS = Object.keys(PV_COUNTRIES) as PvCountry[];

/** Something a company offers, with the name it had for the visitor. */
export interface PvChosen {
  key: string;
  name: string;
}

/**
 * Only in the PV-Konfigurator of a company (./options.ts): what was chosen
 * there and what the calculation takes instead of our values. It is part of
 * the plan, so that the office sees the same numbers as the visitor, whatever
 * is changed later. The server fills it in again before it stores a plan.
 */
export interface PvOwnPart {
  configurator: string;
  name: string;
  country: PvCountry;
  module: PvChosen | null;
  extras: PvChosen[];
  /** Storages there are, in kWh; empty = any size, [0] = none at all. */
  storageSizes: number[];
  /** Null = we calculate it hour by hour. */
  ownUsePercent: number | null;
  /** kWh per kWp and year facing south; null = our value. */
  yieldKwh: number | null;
}

export interface PvPlan {
  version: 1;
  situation: PvSituation | null;
  postalCode: string;
  heating: PvHeating;
  /** Only for electric heating without a heat pump. */
  heatingKwh: number;
  /** Only for a heat pump. */
  heatedAreaM2: number;
  /** Heat demand of the building in kWh per m² and year (Energieausweis). */
  heatDemand: number;
  eCar: PvECar;
  eCarKm: number;
  /** Yearly power use; null = our estimate from the answers above. */
  consumptionKwh: number | null;
  areas: PvArea[];
  /** Null = our suggestion (suggestSize). */
  size: PvSize | null;
  purchaseCt: number;
  feedInCt: number;
  risePercent: number;
  /** Null = from the building: business and farm count as companies. */
  customerType: PvCustomerType | null;
  /** A subsidy the visitor reckons with; we never assume one. */
  subsidyEur: number;
  /** Inverter system chosen from the price list; null = the first one. */
  system: string | null;
  /** Missing on synergie.cc. */
  own?: PvOwnPart;
}

export const PV_LIMITS = {
  areas: 12,
  corners: 40,
  areaM2: 20_000,
  moduleCount: 10_000,
  moduleWp: { min: 100, max: 1_000 },
  consumptionKwh: 1_000_000,
  heatingKwh: 500_000,
  heatedAreaM2: 10_000,
  heatDemand: 500,
  eCarKm: 500_000,
  purchaseCt: { min: 5, max: 80 },
  feedInCt: { min: 0, max: 30 },
  risePercent: { min: 0, max: 10 },
  subsidyEur: 1_000_000,
  ownUsePercent: { min: 1, max: 100 },
  yieldKwh: { min: 500, max: 2_000 },
  /** Storages and extras of one configurator. */
  storageSizes: 12,
  extras: 20,
  /** Larger systems are planned in person, not with a slider. */
  kwp: 100,
  storageKwh: 100,
} as const;

/** Heat demand by the state of the building, for whoever has no certificate. */
export const BUILDING_HEAT_DEMAND = {
  passive: 15,
  lowEnergy: 40,
  new: 50,
  renovated: 90,
  unrenovated: 150,
} as const;

/** Usual values to start from when somebody heats or drives with power. */
export const USUAL_ANSWERS = {
  heatedAreaM2: 140,
  heatDemand: BUILDING_HEAT_DEMAND.renovated,
  heatingKwh: 6000,
  eCarKm: 12_000,
} as const;

export const EMPTY_PV_PLAN: PvPlan = {
  version: 1,
  situation: null,
  postalCode: "",
  heating: "none",
  heatingKwh: 0,
  heatedAreaM2: 0,
  heatDemand: 0,
  eCar: "no",
  eCarKm: 0,
  consumptionKwh: null,
  areas: [],
  size: null,
  purchaseCt: 32,
  feedInCt: 7,
  risePercent: 3.5,
  customerType: null,
  subsidyEur: 0,
  system: null,
};

/** Usual tilt per kind of mounting, as a start for the visitor. */
export const DEFAULT_TILT: Record<PvMount, number> = {
  pitched: 30,
  flat: 10,
  facade: 90,
  ground: 30,
  balcony: 90,
};

export function newPvArea(id: string, mount: PvMount = "pitched"): PvArea {
  return {
    id,
    mount,
    covering: mount === "pitched" ? "tiles" : null,
    mode: "area",
    areaM2: 0,
    moduleCount: 0,
    moduleWp: 450,
    azimuth: 0,
    tilt: DEFAULT_TILT[mount],
    offMonths: [],
    active: true,
    polygon: [],
  };
}

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Any angle as the azimuth we use: above -180 up to 180. */
export function normalizeAzimuth(degrees: number): number {
  const turned = (((degrees + 180) % 360) + 360) % 360;
  return turned === 0 ? 180 : turned - 180;
}

export function customerTypeOf(
  plan: Pick<PvPlan, "customerType" | "situation">
): PvCustomerType {
  if (plan.customerType) return plan.customerType;
  return plan.situation === "business" || plan.situation === "farm"
    ? "company"
    : "private";
}

export const isPostalCode = (
  text: string,
  country: PvCountry = "AT"
): boolean =>
  country === "AT"
    ? /^[1-9]\d{3}$/.test(text)
    : /^\d+$/.test(text) && text.length === PV_COUNTRIES[country];

/** The four digits of an Austrian postal code in a text, else "". */
export function findPostalCode(text: string): string {
  return /(?:^|\D)([1-9]\d{3})(?!\d)/.exec(text)?.[1] ?? "";
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function numberIn(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  return typeof value === "number" && Number.isFinite(value)
    ? clamp(value, min, max)
    : fallback;
}

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[]
): T | null {
  return allowed.find((candidate) => candidate === value) ?? null;
}

function parsePolygon(value: unknown): LatLng[] {
  if (!Array.isArray(value)) return [];
  const points = value
    .slice(0, PV_LIMITS.corners)
    .filter(
      (point): point is LatLng =>
        Array.isArray(point) &&
        point.length === 2 &&
        point.every((n) => typeof n === "number" && Number.isFinite(n)) &&
        Math.abs(point[0]) <= 85 &&
        Math.abs(point[1]) <= 180
    )
    .map(([lat, lng]): LatLng => [lat, lng]);
  return points.length >= 3 ? points : [];
}

function parseArea(value: unknown, index: number): PvArea | null {
  if (!isRecord(value)) return null;
  const mount = oneOf(value.mount, PV_MOUNTS);
  if (!mount) return null;
  const base = newPvArea(`area-${index + 1}`, mount);
  const months = Array.isArray(value.offMonths) ? value.offMonths : [];
  return {
    ...base,
    covering:
      mount === "pitched"
        ? (oneOf(value.covering, PV_COVERINGS) ?? base.covering)
        : null,
    mode: value.mode === "modules" ? "modules" : "area",
    areaM2: numberIn(value.areaM2, 0, PV_LIMITS.areaM2, 0),
    moduleCount: Math.round(
      numberIn(value.moduleCount, 0, PV_LIMITS.moduleCount, 0)
    ),
    moduleWp: numberIn(
      value.moduleWp,
      PV_LIMITS.moduleWp.min,
      PV_LIMITS.moduleWp.max,
      base.moduleWp
    ),
    azimuth: numberIn(value.azimuth, -180, 180, 0),
    tilt: numberIn(value.tilt, 0, 90, base.tilt),
    offMonths: Array.from({ length: 12 }, (_, month) => month).filter((month) =>
      months.includes(month)
    ),
    active: value.active !== false,
    polygon: parsePolygon(value.polygon),
  };
}

const MAX_NAME = 120;

function parseChosen(value: unknown): PvChosen | null {
  if (!isRecord(value)) return null;
  const { key, name } = value;
  return typeof key === "string" && key && typeof name === "string"
    ? { key: key.slice(0, MAX_NAME), name: name.slice(0, MAX_NAME) }
    : null;
}

function parseOwn(value: unknown): PvOwnPart | null {
  if (!isRecord(value)) return null;
  const named = parseChosen({ key: value.configurator, name: value.name });
  if (!named) return null;
  const numberOrNull = (
    input: unknown,
    { min, max }: { min: number; max: number }
  ) => (typeof input === "number" ? numberIn(input, min, max, min) : null);
  return {
    configurator: named.key,
    name: named.name,
    country: oneOf(value.country, PV_COUNTRY_KEYS) ?? "AT",
    module: parseChosen(value.module),
    extras: (Array.isArray(value.extras) ? value.extras : [])
      .slice(0, PV_LIMITS.extras)
      .map(parseChosen)
      .filter((extra): extra is PvChosen => extra !== null),
    storageSizes: (Array.isArray(value.storageSizes) ? value.storageSizes : [])
      .slice(0, PV_LIMITS.storageSizes)
      .filter(
        (size): size is number =>
          typeof size === "number" && size >= 0 && size <= PV_LIMITS.storageKwh
      ),
    ownUsePercent: numberOrNull(value.ownUsePercent, PV_LIMITS.ownUsePercent),
    yieldKwh: numberOrNull(value.yieldKwh, PV_LIMITS.yieldKwh),
  };
}

/**
 * A plan from outside (browser storage, request, database) as a clean plan:
 * unknown values fall back to the defaults, numbers are kept within
 * PV_LIMITS. Null if it is no plan at all.
 */
export function parsePvPlan(input: unknown): PvPlan | null {
  if (!isRecord(input) || input.version !== 1) return null;
  const areas = Array.isArray(input.areas) ? input.areas : [];
  const size = isRecord(input.size) ? input.size : null;
  const postalCode =
    typeof input.postalCode === "string" ? input.postalCode.trim() : "";
  const d = EMPTY_PV_PLAN;
  const own = parseOwn(input.own);

  return {
    version: 1,
    situation: oneOf(input.situation, PV_SITUATIONS),
    postalCode: isPostalCode(postalCode, own?.country) ? postalCode : "",
    heating: oneOf(input.heating, PV_HEATINGS) ?? d.heating,
    heatingKwh: numberIn(input.heatingKwh, 0, PV_LIMITS.heatingKwh, 0),
    heatedAreaM2: numberIn(input.heatedAreaM2, 0, PV_LIMITS.heatedAreaM2, 0),
    heatDemand: numberIn(input.heatDemand, 0, PV_LIMITS.heatDemand, 0),
    eCar: oneOf(input.eCar, PV_E_CARS) ?? d.eCar,
    eCarKm: numberIn(input.eCarKm, 0, PV_LIMITS.eCarKm, 0),
    consumptionKwh:
      typeof input.consumptionKwh === "number" && input.consumptionKwh > 0
        ? numberIn(input.consumptionKwh, 0, PV_LIMITS.consumptionKwh, 0)
        : null,
    areas: areas
      .slice(0, PV_LIMITS.areas)
      .map(parseArea)
      .filter((area): area is PvArea => area !== null),
    size: size
      ? {
          kwp: numberIn(size.kwp, 0, PV_LIMITS.kwp, 0),
          storageKwh: numberIn(size.storageKwh, 0, PV_LIMITS.storageKwh, 0),
        }
      : null,
    purchaseCt: numberIn(
      input.purchaseCt,
      PV_LIMITS.purchaseCt.min,
      PV_LIMITS.purchaseCt.max,
      d.purchaseCt
    ),
    feedInCt: numberIn(
      input.feedInCt,
      PV_LIMITS.feedInCt.min,
      PV_LIMITS.feedInCt.max,
      d.feedInCt
    ),
    risePercent: numberIn(
      input.risePercent,
      PV_LIMITS.risePercent.min,
      PV_LIMITS.risePercent.max,
      d.risePercent
    ),
    customerType: oneOf(input.customerType, PV_CUSTOMER_TYPES),
    subsidyEur: numberIn(input.subsidyEur, 0, PV_LIMITS.subsidyEur, 0),
    system:
      typeof input.system === "string" && input.system.trim()
        ? input.system.trim().slice(0, 60)
        : null,
    ...(own ? { own } : {}),
  };
}
