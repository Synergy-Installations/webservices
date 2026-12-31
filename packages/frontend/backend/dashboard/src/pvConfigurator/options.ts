/**
 * What a company decides about its own PV-Konfigurator: its modules,
 * storages, extras, assumptions, region and texts, and how much of a price
 * visitors see. Pure. synergie.cc has none of this (plan.own is missing).
 */
import { isKey } from "../forms/keys";
import {
  isObject,
  readNumber,
  readText,
  todayInVienna,
} from "../platform/inputs";
import { isCents } from "../platform/money";
import { parseProvenance, type Sourced } from "../platform/provenance";
import { BASE_YIELD } from "./energy";
import {
  customerTypeOf,
  EMPTY_PV_PLAN,
  isPostalCode,
  PV_COUNTRIES,
  PV_COUNTRY_KEYS,
  PV_LIMITS,
  type PvChosen,
  type PvCountry,
  type PvPlan,
} from "./plan";
import {
  exactPrices,
  guidePrices,
  PRICE_STEP,
  type PriceTerms,
  type PvGuidePrices,
  type PvPriceList,
} from "./prices";
import { pvFormats } from "./summary";

export const PV_OPTION_LIMITS = {
  modules: 12,
  extras: PV_LIMITS.extras,
  storageSizes: PV_LIMITS.storageSizes,
  regions: 100,
  name: 80,
  text: 600,
  rangePercent: { min: 1, max: 50 },
  vatPercent: { min: 0, max: 30 },
} as const;

export interface PvModule extends PvChosen {
  /** Power of one module. */
  wp: number;
}

export interface PvExtra extends PvChosen {
  text: string;
  /** Net, in whole cents. Null: the visitor can wish for it, without price. */
  price: Sourced<number> | null;
}

export const PRICE_DISPLAYS = {
  exact: "Genauer Preis",
  range: "Von–bis",
  none: "Kein Preis",
} as const;
export type PriceDisplay = keyof typeof PRICE_DISPLAYS;

/** Numbers a company can have its own value for; `standard` is ours. */
export const PV_ASSUMPTIONS = {
  purchaseCt: {
    label: "Strompreis",
    unit: "ct/kWh",
    help: "Was der Kunde heute für Strom aus dem Netz zahlt. Er kann den Wert ändern.",
    ...PV_LIMITS.purchaseCt,
    standard: EMPTY_PV_PLAN.purchaseCt,
  },
  feedInCt: {
    label: "Einspeisung",
    unit: "ct/kWh",
    help: "Was er für verkauften Strom bekommt. Er kann den Wert ändern.",
    ...PV_LIMITS.feedInCt,
    standard: EMPTY_PV_PLAN.feedInCt,
  },
  risePercent: {
    label: "Strom wird teurer um",
    unit: "% im Jahr",
    help: "Für den Vergleich über mehrere Jahre. Er kann den Wert ändern.",
    ...PV_LIMITS.risePercent,
    standard: EMPTY_PV_PLAN.risePercent,
  },
  ownUsePercent: {
    label: "Eigenverbrauch",
    unit: "% des Ertrags",
    help: "Mit einer festen Zahl ändert der Speicher das Ergebnis nicht mehr.",
    ...PV_LIMITS.ownUsePercent,
    standard: null,
  },
  yieldKwh: {
    label: "Ertrag",
    unit: "kWh je kWp",
    help: "Im Jahr, bei Südausrichtung und 30° Neigung.",
    ...PV_LIMITS.yieldKwh,
    standard: BASE_YIELD,
  },
} as const;
export type PvAssumption = keyof typeof PV_ASSUMPTIONS;
export const PV_ASSUMPTION_KEYS = Object.keys(PV_ASSUMPTIONS) as PvAssumption[];

/** Sentences a company can write itself, and which of ours they replace. */
export const PV_OWN_TEXTS = {
  building: { label: "Einleitung bei „Gebäude“", replaces: "building.intro" },
  consumption: {
    label: "Einleitung bei „Strombedarf“",
    replaces: "consumption.intro",
  },
  roof: { label: "Einleitung bei „Dach“", replaces: "roof.intro" },
  result: { label: "Einleitung bei „Ergebnis“", replaces: "result.intro" },
  priceNote: { label: "Hinweis unter dem Preis", replaces: "price.note" },
  noPrice: {
    label: "Wenn kein Preis gezeigt wird",
    replaces: "price.reasons.hidden",
  },
  outside: {
    label: "Wenn jemand außerhalb Ihres Gebiets wohnt",
    replaces: "building.outside",
  },
} as const;
export type PvOwnText = keyof typeof PV_OWN_TEXTS;
export const PV_OWN_TEXT_KEYS = Object.keys(PV_OWN_TEXTS) as PvOwnText[];

export interface PvOptions {
  /** At least one; the first is the usual one. */
  countries: PvCountry[];
  /** Beginnings of postal codes, „AT-80“; empty = everywhere. */
  regions: string[];
  /** Empty: the visitor enters the power of a module himself. */
  modules: PvModule[];
  storage: {
    isOffered: boolean;
    /** kWh, rising; empty = any size. */
    sizes: number[];
  };
  extras: PvExtra[];
  prices: {
    show: PriceDisplay;
    /** For „von–bis“. */
    rangePercent: number;
    vatPercent: number;
  };
  /** Null = our value. */
  assumptions: Record<PvAssumption, Sourced<number> | null>;
  /** "" = our sentence. */
  texts: Record<PvOwnText, string>;
}

const everyKey = <K extends string, V>(keys: readonly K[], value: V) =>
  Object.fromEntries(keys.map((key) => [key, value])) as Record<K, V>;

export const STANDARD_PV_OPTIONS: PvOptions = {
  countries: ["AT"],
  regions: [],
  modules: [],
  storage: { isOffered: true, sizes: [] },
  extras: [],
  prices: { show: "range", rangePercent: 10, vatPercent: 20 },
  assumptions: everyKey(PV_ASSUMPTION_KEYS, null),
  texts: everyKey(PV_OWN_TEXT_KEYS, ""),
};

// --- Reading what was typed --------------------------------------------------

type Errors = Record<string, string>;

const listOf = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const isBetween = (
  value: number | null,
  { min, max }: { min: number; max: number }
): value is number => value !== null && value >= min && value <= max;

const between = ({ min, max }: { min: number; max: number }): string =>
  `Bitte eine Zahl zwischen ${String(min).replace(".", ",")} und ${max}.`;

/** „80“, „DE 88“ or „8010“ as „AT-80“; null if it is no postal code. */
function readRegion(value: unknown, home: PvCountry): string | null {
  const match = /^(?:([A-Z]{2})[\s-]*)?(\d{1,5})$/.exec(
    readText(value).toUpperCase()
  );
  if (!match) return null;
  const country = (match[1] ?? home) as PvCountry;
  return PV_COUNTRY_KEYS.includes(country) &&
    match[2].length <= PV_COUNTRIES[country]
    ? `${country}-${match[2]}`
    : null;
}

/** As somebody types it: the usual country is left out. */
export const writeRegions = ({
  regions,
  countries,
}: Pick<PvOptions, "regions" | "countries">): string =>
  regions
    .map((region) => {
      const [country, start] = region.split("-");
      return country === countries[0] ? start : `${country} ${start}`;
    })
    .join(", ");

const once = <T>(values: T[]): T[] => Array.from(new Set(values));

/**
 * Everything the dashboard sends. Errors are German and say by their name
 * which field they belong to („modules.0.wp“).
 */
export function parsePvOptions(
  input: unknown,
  today: string = todayInVienna()
): { value: PvOptions } | { errors: Errors } {
  const raw = isObject(input) ? input : {};
  const errors: Errors = {};
  const limits = PV_OPTION_LIMITS;

  const countries = once(
    listOf(raw.countries).filter((entry): entry is PvCountry =>
      PV_COUNTRY_KEYS.includes(entry as PvCountry)
    )
  );
  if (!countries.length) errors.countries = "Bitte mindestens ein Land.";

  const typedRegions = (
    typeof raw.regions === "string"
      ? raw.regions.split(/[,;\n]/)
      : listOf(raw.regions)
  ).filter((entry) => readText(entry));
  const regions = once(
    typedRegions.flatMap((entry) => {
      const region = readRegion(entry, countries[0] ?? "AT");
      if (!region) {
        errors.regions = `„${readText(entry).slice(0, 20)}“ ist kein Anfang einer Postleitzahl.`;
        return [];
      }
      return [region];
    })
  );
  if (regions.length > limits.regions) {
    errors.regions = `Höchstens ${limits.regions} Gebiete.`;
  }

  /** Things with a key and a name, one below the other. */
  const things = (
    field: "modules" | "extras",
    max: number
  ): (Record<string, unknown> & PvChosen)[] => {
    const entries = listOf(raw[field]).filter(isObject);
    if (entries.length > max) errors[field] = `Höchstens ${max}.`;
    const keys = new Set<string>();
    return entries.slice(0, max).flatMap((entry, index) => {
      const { key } = entry;
      if (!isKey(key) || keys.has(key)) return [];
      keys.add(key);
      const name = readText(entry.name);
      if (!name) errors[`${field}.${index}.name`] = "Bitte einen Namen.";
      return [{ ...entry, key, name: name.slice(0, limits.name) }];
    });
  };

  const modules = things("modules", limits.modules).map(
    ({ key, name, ...entry }, index): PvModule => {
      const wp = readNumber(entry.wp);
      if (!isBetween(wp, PV_LIMITS.moduleWp)) {
        errors[`modules.${index}.wp`] = between(PV_LIMITS.moduleWp);
      }
      return { key, name, wp: wp ?? 0 };
    }
  );

  const extras = things("extras", limits.extras).map(
    ({ key, name, ...entry }, index): PvExtra => ({
      key,
      name,
      text: readText(entry.text).slice(0, limits.text),
      price: sourced(
        entry.price,
        `extras.${index}.price`,
        (value) => (isCents(value) && value >= 0 ? value : null),
        "Bitte einen Betrag, zum Beispiel 150,00."
      ),
    })
  );

  const storage = isObject(raw.storage) ? raw.storage : {};
  const isOffered = storage.isOffered !== false;
  const sizes = listOf(storage.sizes).map((size) => readNumber(size));
  if (
    sizes.some(
      (size) => !isBetween(size, { min: 0.1, max: PV_LIMITS.storageKwh })
    )
  ) {
    errors["storage.sizes"] =
      `Bitte in jedes Feld eine Größe bis ${PV_LIMITS.storageKwh} kWh.`;
  } else if (sizes.length > limits.storageSizes) {
    errors["storage.sizes"] = `Höchstens ${limits.storageSizes} Größen.`;
  }

  const prices = isObject(raw.prices) ? raw.prices : {};
  const show =
    typeof prices.show === "string" && prices.show in PRICE_DISPLAYS
      ? (prices.show as PriceDisplay)
      : STANDARD_PV_OPTIONS.prices.show;
  const rangePercent = readNumber(prices.rangePercent);
  if (show === "range" && !isBetween(rangePercent, limits.rangePercent)) {
    errors["prices.rangePercent"] = between(limits.rangePercent);
  }
  const vatPercent = readNumber(prices.vatPercent);
  if (!isBetween(vatPercent, limits.vatPercent)) {
    errors["prices.vatPercent"] = between(limits.vatPercent);
  }

  function sourced(
    value: unknown,
    field: string,
    read: (value: unknown) => number | null,
    wrong: string
  ): Sourced<number> | null {
    if (!isObject(value)) return null;
    const number = read(value.value);
    if (number === null) errors[field] = wrong;
    const basis = parseProvenance(value, today);
    if ("error" in basis) {
      const place = readText(value.source) ? "asOf" : "source";
      errors[`${field}.${place}`] = basis.error;
      return null;
    }
    return { value: number ?? 0, ...basis.value };
  }

  const assumed = isObject(raw.assumptions) ? raw.assumptions : {};
  const assumptions = Object.fromEntries(
    PV_ASSUMPTION_KEYS.map((key) => {
      const limit = PV_ASSUMPTIONS[key];
      return [
        key,
        sourced(
          assumed[key],
          `assumptions.${key}`,
          (value) => {
            const number = readNumber(value);
            return isBetween(number, limit) ? number : null;
          },
          between(limit)
        ),
      ];
    })
  ) as PvOptions["assumptions"];

  const texts = isObject(raw.texts) ? raw.texts : {};

  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      countries,
      regions,
      modules,
      storage: {
        isOffered,
        sizes: once(sizes as number[]).sort((a, b) => a - b),
      },
      extras,
      prices: {
        show,
        rangePercent: rangePercent ?? STANDARD_PV_OPTIONS.prices.rangePercent,
        vatPercent: vatPercent as number,
      },
      assumptions,
      texts: Object.fromEntries(
        PV_OWN_TEXT_KEYS.map((key) => [
          key,
          readText(texts[key]).slice(0, limits.text),
        ])
      ) as PvOptions["texts"],
    },
  };
}

/** What is stored; whatever cannot be read any more is as it is with us. */
export function readPvOptions(stored: unknown): PvOptions {
  const raw = isObject(stored) ? stored : {};
  // Stored after `parsePvOptions`: a day that was fine then stays fine.
  const read = parsePvOptions({ ...STANDARD_PV_OPTIONS, ...raw }, "9999-12-31");
  if ("value" in read) return read.value;
  const broken = new Set(
    Object.keys(read.errors).map((field) => field.split(".")[0])
  );
  const rest = Object.fromEntries(
    Object.entries(raw).filter(([key]) => !broken.has(key))
  );
  const again = parsePvOptions(
    { ...STANDARD_PV_OPTIONS, ...rest },
    "9999-12-31"
  );
  return "value" in again ? again.value : STANDARD_PV_OPTIONS;
}

// --- For visitors ------------------------------------------------------------

/** What the page of a questionnaire gets; no price of an extra. */
export interface ShownPvOptions extends Omit<PvOptions, "extras"> {
  key: string;
  name: string;
  extras: (PvChosen & { text: string })[];
}

export const shownPvOptions = (
  key: string,
  name: string,
  { extras, ...options }: PvOptions
): ShownPvOptions => ({
  ...options,
  key,
  name,
  extras: extras.map(({ key: extra, name: title, text }) => ({
    key: extra,
    name: title,
    text,
  })),
});

/**
 * The plan as this configurator allows it: only what the company offers, and
 * its assumptions. `null` is the standard one, as on synergie.cc.
 */
export function fitPlan(
  { own, ...plan }: PvPlan,
  options: ShownPvOptions | null
): PvPlan {
  if (!options) {
    return {
      ...plan,
      postalCode: isPostalCode(plan.postalCode) ? plan.postalCode : "",
    };
  }
  const { countries, modules, storage, extras, assumptions } = options;
  const country =
    own && countries.includes(own.country) ? own.country : countries[0];
  const module =
    modules.find(({ key }) => key === own?.module?.key) ?? modules[0] ?? null;
  const wished = new Set(own?.extras.map(({ key }) => key));
  const only = ({ key, name }: PvChosen): PvChosen => ({ key, name });
  return {
    ...plan,
    postalCode: isPostalCode(plan.postalCode, country) ? plan.postalCode : "",
    areas: module
      ? plan.areas.map((area) => ({ ...area, moduleWp: module.wp }))
      : plan.areas,
    own: {
      configurator: options.key,
      name: options.name,
      country,
      module: module && only(module),
      extras: extras.filter(({ key }) => wished.has(key)).map(only),
      storageSizes: storage.isOffered
        ? storage.sizes.length
          ? [0, ...storage.sizes]
          : []
        : [0],
      ownUsePercent: assumptions.ownUsePercent?.value ?? null,
      yieldKwh: assumptions.yieldKwh?.value ?? null,
    },
  };
}

/** Where a visitor begins. */
export function newPlan(options: ShownPvOptions | null): PvPlan {
  if (!options) return EMPTY_PV_PLAN;
  const { purchaseCt, feedInCt, risePercent } = options.assumptions;
  return fitPlan(
    {
      ...EMPTY_PV_PLAN,
      ...(purchaseCt ? { purchaseCt: purchaseCt.value } : {}),
      ...(feedInCt ? { feedInCt: feedInCt.value } : {}),
      ...(risePercent ? { risePercent: risePercent.value } : {}),
    },
    options
  );
}

/** False only if a postal code is known and the company does not go there. */
export function isInRegion(
  { regions }: Pick<PvOptions, "regions">,
  plan: Pick<PvPlan, "postalCode" | "own">
): boolean {
  if (!regions.length || !plan.postalCode) return true;
  const place = `${plan.own?.country ?? "AT"}-${plan.postalCode}`;
  return regions.some((region) => place.startsWith(region));
}

// --- Prices ------------------------------------------------------------------

function termsOf(
  { prices, extras }: Pick<PvOptions, "prices" | "extras">,
  plan: Pick<PvPlan, "own">
): { terms: PriceTerms; without: string[] } {
  const wished = new Set(plan.own?.extras.map(({ key }) => key));
  const chosen = extras.filter(({ key }) => wished.has(key));
  return {
    terms: {
      range: prices.show === "range" ? prices.rangePercent / 100 : 0,
      step: PRICE_STEP,
      vat: prices.vatPercent / 100,
      extrasCents: chosen.reduce(
        (sum, { price }) => sum + (price?.value ?? 0),
        0
      ),
    },
    without: chosen.filter(({ price }) => !price).map(({ name }) => name),
  };
}

/** What a visitor sees; without options as on synergie.cc. */
export function ownGuidePrices(
  list: PvPriceList | null,
  options: PvOptions | null,
  plan: PvPlan
): PvGuidePrices {
  if (!options) return guidePrices(list, plan);
  if (options.prices.show === "none") {
    return { status: "personal", reason: "hidden" };
  }
  if (!isInRegion(options, plan)) {
    return { status: "personal", reason: "region" };
  }
  const { terms, without } = termsOf(options, plan);
  const guide = guidePrices(list, plan, terms);
  return guide.status === "ok" && without.length
    ? { ...guide, without }
    : guide;
}

/** The exact prices for the e-mail to the office, whatever visitors see. */
export function officePriceRows(
  list: PvPriceList | null,
  options: PvOptions | null,
  plan: PvPlan
): [string, string][] {
  if (!list) return [];
  const { terms, without } = options
    ? termsOf(options, plan)
    : { terms: undefined, without: [] };
  const { euro } = pvFormats("at-AT");
  const isPrivate = customerTypeOf(plan) === "private";
  const rows = (exactPrices(list, plan, terms) ?? []).map(
    ({ system, net, total }): [string, string] => [
      `Preis laut Ihrer Liste, ${system}${system === plan.system ? " (gewählt)" : ""}`,
      `${euro(net)} netto${isPrivate ? `, ${euro(total)} inkl. USt` : ""}`,
    ]
  );
  return rows.length && without.length
    ? [...rows, ["Nicht im Preis enthalten", without.join(", ")]]
    : rows;
}
