/**
 * The values the calculation of an offer works with: prices for the work,
 * surcharges, driving, Aufschläge and the prices of the Montagepartner. Pure.
 *
 * They are typed on „Partner & Preise“ and delivered empty: no price and no
 * Aufschlag is part of the code. What is missing, the calculation names.
 *
 * All prices are what it costs SYNERGIE (net, in cents); the Aufschlag makes
 * the price for the customer out of it.
 */
import {
  isKeyOf,
  OFFER_GROUPS,
  OfferGroup,
  ROOF_TYPES,
  RoofType,
} from "../material/groups";
import { isObject, readNumber, readText } from "../platform/inputs";
import { formatCents, isCents, parseEuro } from "../platform/money";
import { parseProvenance, Provenance } from "../platform/provenance";

import {
  type PricesByService,
  readPricesByService,
} from "../services/positions";

/** Who gets the offer; the Aufschlag differs. */
export const CUSTOMER_TYPES = {
  private: "Privat",
  company: "Firma",
} as const;
export type CustomerType = keyof typeof CUSTOMER_TYPES;

/** Surcharges with a price per kWp. The cable ones need a length. */
export const SURCHARGES = {
  cableDown: { label: "Kabel hinunter", needsLength: true },
  toDcBox: { label: "Kabel bis zur DC-Box", needsLength: true },
  toInverter: { label: "Kabel bis zum Wechselrichter", needsLength: true },
  hardRouting: { label: "Erschwerte Kabelverlegung", needsLength: true },
  crossRail: { label: "Kreuzverbund", needsLength: false },
  steepRoof: { label: "Steildach", needsLength: false },
  highBuilding: { label: "Hohes Gebäude", needsLength: false },
  optimizers: { label: "Optimierer setzen", needsLength: false },
} as const;
export type SurchargeKey = keyof typeof SURCHARGES;

/** Surcharges without a fixed price: the office types the amount. */
export const EFFORT_SURCHARGES = {
  roofReplacement: "Dachanbindung mit Blechersatz",
  complexLayout: "Komplexe Anordnung der Paneele",
  roofStructure: "Zusätzliche Dachkonstruktion",
  changeWork: "Änderungsarbeiten (z. B. Blitzschutz, Satellit)",
} as const;
export type EffortKey = keyof typeof EFFORT_SURCHARGES;

/** How far a Montagepartner works; each step includes the ones before. */
export const PARTNER_SCOPES = {
  roof: "Dachmontage",
  cable: "Dachmontage und Kabel hinunter",
  dcBox: "bis zur DC-Box",
  inverter: "bis zum Wechselrichter",
} as const;
export type PartnerScope = keyof typeof PARTNER_SCOPES;

/** Single amounts, each with its own meaning. */
export const RUNNING_COSTS = {
  electrical: { label: "Elektroinstallation (AC)", unit: "€ pauschal" },
  km: { label: "Fahrt", unit: "€ je km" },
  storage: { label: "Lagerhaltung", unit: "€ je kWp" },
  management: { label: "Projektmanagement", unit: "€ je kWp" },
  night: { label: "Nächtigung", unit: "€ je Person und Nacht" },
} as const;
export type RunningCost = keyof typeof RUNNING_COSTS;

export interface LabourTier {
  /** For systems smaller than this; null: for all larger ones. */
  belowKwp: number | null;
  /** Per kWp. */
  cents: number;
}

export interface LengthStep {
  /** For cables shorter than this. */
  belowMetres: number;
  factor: number;
}

export interface PartnerExtra {
  label: string;
  /** Below 0 it makes the work cheaper. */
  cents: number;
  per: "kwp" | "flat";
}

/** The parts of the values; each is saved by itself, with its source. */
export interface ValueSections {
  labour: {
    /** Which of the two tables counts. */
    basis: "size" | "roof";
    tiers: LabourTier[];
    /** Per kWp. */
    roofs: Partial<Record<RoofType, number>>;
  };
  surcharges: {
    /** From this size on the second list counts. */
    boundaryKwp: number | null;
    steps: LengthStep[];
    /** Per kWp, below the boundary. */
    small: Partial<Record<SurchargeKey, number>>;
    /** Per kWp, from the boundary on. */
    large: Partial<Record<SurchargeKey, number>>;
  };
  running: Partial<Record<RunningCost, number>>;
  margins: Record<CustomerType, Partial<Record<OfferGroup, number>>>;
  check: {
    /** What an hour of a person costs. */
    hourCents: number | null;
    /** How much more than the costs has to come in, in percent. */
    reservePercent: number | null;
  };
  partner: {
    /** Per kWp. */
    scopes: Partial<Record<PartnerScope, number>>;
    extras: PartnerExtra[];
  };
}
export type ValueSection = keyof ValueSections;

export const VALUE_SECTIONS: Record<
  ValueSection,
  { name: string; help: string }
> = {
  labour: {
    name: "Montage am Dach",
    help: "Was die Montage je kWp kostet, nach Größe der Anlage oder nach Dachart.",
  },
  surcharges: {
    name: "Aufpreise",
    help: "Was dazukommt, je kWp. Je länger der Kabelweg, desto höher der Faktor.",
  },
  running: {
    name: "Elektro, Fahrt und Organisation",
    help: "Einzelne Beträge, die in ein Angebot kommen können.",
  },
  margins: {
    name: "Aufschläge",
    help: "Was auf den Einkaufspreis kommt, in Prozent. Im Angebot lässt es sich je Zeile ändern.",
  },
  check: {
    name: "Reicht der Preis?",
    help: "Damit wird geprüft, ob der Preis die geplanten Stunden deckt.",
  },
  partner: {
    name: "Montagepartner",
    help: "Was eine Subfirma je kWp verlangt, je nachdem, wie weit sie arbeitet.",
  },
};
export const VALUE_SECTION_KEYS = Object.keys(VALUE_SECTIONS) as ValueSection[];

export type CalculationValues = ValueSections & {
  /** „Typische Positionen“ of other services than Photovoltaik. */
  services?: PricesByService;
  /** Where the numbers of a part are from; missing while it is empty. */
  provenance: Partial<Record<ValueSection, Provenance>>;
};

export const EMPTY_VALUES: CalculationValues = {
  labour: { basis: "size", tiers: [], roofs: {} },
  surcharges: { boundaryKwp: null, steps: [], small: {}, large: {} },
  running: {},
  margins: { private: {}, company: {} },
  check: { hourCents: null, reservePercent: null },
  partner: { scopes: {}, extras: [] },
  provenance: {},
};

export const VALUE_LIMITS = {
  tiers: 20,
  steps: 12,
  extras: 20,
  kwp: 100_000,
  metres: 1_000,
  factor: 100,
  percent: 500,
  label: 120,
} as const;

/* ------------------------------------------------------------------ */
/* Reading what was typed                                               */
/* ------------------------------------------------------------------ */

/** Sentences by the place of the field: „tiers.0.cents“, „source“. */
export type ValueErrors = Record<string, string>;

class Reader {
  readonly errors: ValueErrors = {};

  private isEmpty(value: unknown): boolean {
    return typeof value !== "number" && readText(value) === "";
  }

  /** An amount in cents: a number of cents, or typed text in Euro. */
  cents(place: string, value: unknown, allowNegative = false): number | null {
    if (this.isEmpty(value)) return null;
    const cents = isCents(value) ? value : parseEuro(value);
    if (cents === null || (cents < 0 && !allowNegative)) {
      this.errors[place] = "Bitte einen Betrag eintragen, zum Beispiel 12,50.";
      return null;
    }
    return cents;
  }

  number(
    place: string,
    value: unknown,
    max: number,
    allowZero = false
  ): number | null {
    if (this.isEmpty(value)) return null;
    const number = readNumber(value);
    if (number === null || number < 0 || number > max) {
      this.errors[place] = "Bitte eine Zahl eintragen.";
      return null;
    }
    if (number === 0 && !allowZero) {
      this.errors[place] = "Bitte eine Zahl über 0 eintragen.";
      return null;
    }
    return number;
  }

  required<T>(place: string, value: T | null, sentence: string): T | null {
    if (value === null && !this.errors[place]) this.errors[place] = sentence;
    return value;
  }
}

const listOf = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isObject) : [];

const hasText = (row: Record<string, unknown>, fields: string[]) =>
  fields.some(
    (field) => typeof row[field] === "number" || readText(row[field]) !== ""
  );

/** Prices by the keys of a list; empty ones are left out. */
function pricesOf<K extends string>(
  reader: Reader,
  place: string,
  keys: readonly K[],
  value: unknown
): Partial<Record<K, number>> {
  const input = isObject(value) ? value : {};
  const prices: Partial<Record<K, number>> = {};
  for (const key of keys) {
    const cents = reader.cents(`${place}.${key}`, input[key]);
    if (cents !== null) prices[key] = cents;
  }
  return prices;
}

const keysOf = <T extends object>(list: T) =>
  Object.keys(list) as (keyof T & string)[];

const PARSERS: {
  [S in ValueSection]: (
    reader: Reader,
    input: Record<string, unknown>
  ) => ValueSections[S];
} = {
  labour: (reader, input) => {
    const tiers: LabourTier[] = [];
    listOf(input.tiers)
      .filter((row) => hasText(row, ["belowKwp", "cents"]))
      .forEach((row, index, rows) => {
        const place = `tiers.${index}`;
        const belowKwp = reader.number(
          `${place}.belowKwp`,
          row.belowKwp,
          VALUE_LIMITS.kwp
        );
        const cents = reader.required(
          `${place}.cents`,
          reader.cents(`${place}.cents`, row.cents),
          "Bitte den Preis eintragen."
        );
        const before = tiers[index - 1]?.belowKwp;
        if (belowKwp === null && index < rows.length - 1) {
          reader.errors[`${place}.belowKwp`] ??=
            "Nur die letzte Stufe darf ohne Grenze sein.";
        } else if (belowKwp !== null && before && belowKwp <= before) {
          reader.errors[`${place}.belowKwp`] =
            "Die Stufen müssen von klein nach groß gehen.";
        }
        tiers.push({ belowKwp, cents: cents ?? 0 });
      });
    if (tiers.length > VALUE_LIMITS.tiers) {
      reader.errors.tiers = `Es sind höchstens ${VALUE_LIMITS.tiers} Stufen möglich.`;
    }
    return {
      basis: input.basis === "roof" ? "roof" : "size",
      tiers,
      roofs: pricesOf(reader, "roofs", keysOf(ROOF_TYPES), input.roofs),
    };
  },

  surcharges: (reader, input) => {
    const steps: LengthStep[] = [];
    listOf(input.steps)
      .filter((row) => hasText(row, ["belowMetres", "factor"]))
      .forEach((row, index) => {
        const place = `steps.${index}`;
        const belowMetres = reader.required(
          `${place}.belowMetres`,
          reader.number(
            `${place}.belowMetres`,
            row.belowMetres,
            VALUE_LIMITS.metres
          ),
          "Bitte die Länge eintragen."
        );
        const factor = reader.required(
          `${place}.factor`,
          reader.number(`${place}.factor`, row.factor, VALUE_LIMITS.factor),
          "Bitte den Faktor eintragen."
        );
        const before = steps[index - 1]?.belowMetres;
        if (belowMetres !== null && before && belowMetres <= before) {
          reader.errors[`${place}.belowMetres`] =
            "Die Längen müssen von kurz nach lang gehen.";
        }
        steps.push({ belowMetres: belowMetres ?? 0, factor: factor ?? 0 });
      });
    if (steps.length > VALUE_LIMITS.steps) {
      reader.errors.steps = `Es sind höchstens ${VALUE_LIMITS.steps} Längen möglich.`;
    }
    const keys = keysOf(SURCHARGES);
    const small = pricesOf(reader, "small", keys, input.small);
    const large = pricesOf(reader, "large", keys, input.large);
    const boundaryKwp = reader.number(
      "boundaryKwp",
      input.boundaryKwp,
      VALUE_LIMITS.kwp
    );
    if (Object.keys(large).length) {
      reader.required(
        "boundaryKwp",
        boundaryKwp,
        "Bitte eintragen, ab welcher Größe die zweite Liste gilt."
      );
    }
    return { boundaryKwp, steps, small, large };
  },

  running: (reader, input) =>
    pricesOf(reader, "running", keysOf(RUNNING_COSTS), input),

  margins: (reader, input) => {
    const read = (type: CustomerType) => {
      const values = isObject(input[type]) ? input[type] : {};
      const margins: Partial<Record<OfferGroup, number>> = {};
      for (const group of keysOf(OFFER_GROUPS)) {
        const percent = reader.number(
          `${type}.${group}`,
          (values as Record<string, unknown>)[group],
          VALUE_LIMITS.percent,
          true
        );
        if (percent !== null) margins[group] = percent;
      }
      return margins;
    };
    return { private: read("private"), company: read("company") };
  },

  check: (reader, input) => ({
    hourCents: reader.cents("hourCents", input.hourCents),
    reservePercent: reader.number(
      "reservePercent",
      input.reservePercent,
      VALUE_LIMITS.percent,
      true
    ),
  }),

  partner: (reader, input) => {
    const extras: PartnerExtra[] = listOf(input.extras)
      .filter((row) => hasText(row, ["label", "cents"]))
      .slice(0, VALUE_LIMITS.extras)
      .map((row, index) => {
        const place = `extras.${index}`;
        const label = readText(row.label);
        if (!label) {
          reader.errors[`${place}.label`] = "Bitte eintragen, wofür das ist.";
        } else if (label.length > VALUE_LIMITS.label) {
          reader.errors[`${place}.label`] =
            `Bitte höchstens ${VALUE_LIMITS.label} Zeichen.`;
        }
        const cents = reader.required(
          `${place}.cents`,
          reader.cents(`${place}.cents`, row.cents, true),
          "Bitte den Betrag eintragen."
        );
        return {
          label,
          cents: cents ?? 0,
          per: row.per === "flat" ? "flat" : "kwp",
        };
      });
    return {
      scopes: pricesOf(reader, "scopes", keysOf(PARTNER_SCOPES), input.scopes),
      extras,
    };
  },
};

/** Has somebody entered anything in this part? */
export function isSectionEmpty(
  section: ValueSection,
  values: ValueSections
): boolean {
  switch (section) {
    case "labour":
      return (
        !values.labour.tiers.length && !Object.keys(values.labour.roofs).length
      );
    case "surcharges": {
      const { steps, small, large, boundaryKwp } = values.surcharges;
      return (
        !steps.length &&
        boundaryKwp === null &&
        !Object.keys(small).length &&
        !Object.keys(large).length
      );
    }
    case "running":
      return !Object.keys(values.running).length;
    case "margins":
      return (
        !Object.keys(values.margins.private).length &&
        !Object.keys(values.margins.company).length
      );
    case "check":
      return (
        values.check.hourCents === null && values.check.reservePercent === null
      );
    case "partner":
      return (
        !Object.keys(values.partner.scopes).length &&
        !values.partner.extras.length
      );
  }
}

/** Aufschläge are a decision, not a number from somewhere. */
export const needsProvenance = (section: ValueSection): boolean =>
  section !== "margins";

export interface SavedSection<S extends ValueSection = ValueSection> {
  section: S;
  value: ValueSections[S];
  /** Null for an empty part and for Aufschläge. */
  provenance: Provenance | null;
}

/**
 * Checks one part as the page sends it: `{ section, value, provenance }`,
 * numbers as they were typed. The same check runs in the browser.
 */
export function parseValueSection(
  body: unknown,
  today?: string
): { value: SavedSection } | { errors: ValueErrors } {
  const input = isObject(body) ? body : {};
  if (!isKeyOf(VALUE_SECTIONS, input.section)) {
    return { errors: { section: "Diesen Bereich gibt es nicht." } };
  }
  const section = input.section;
  const reader = new Reader();
  const value = PARSERS[section](
    reader,
    isObject(input.value) ? input.value : {}
  );
  if (Object.keys(reader.errors).length) return { errors: reader.errors };

  const isEmpty = isSectionEmpty(section, {
    ...EMPTY_VALUES,
    [section]: value,
  });
  if (isEmpty || !needsProvenance(section)) {
    return { value: { section, value, provenance: null } };
  }
  const provenance = parseProvenance(input.provenance, today);
  if ("error" in provenance) return { errors: { source: provenance.error } };
  return { value: { section, value, provenance: provenance.value } };
}

/** Whatever the database holds, as values; broken parts count as empty. */
export function readValues(stored: unknown): CalculationValues {
  const input = isObject(stored) ? stored : {};
  const provenance = isObject(input.provenance) ? input.provenance : {};
  const values: CalculationValues = { ...EMPTY_VALUES, provenance: {} };
  for (const section of VALUE_SECTION_KEYS) {
    const parsed = parseValueSection(
      { section, value: input[section], provenance: provenance[section] },
      // A clock that is a day off must not empty the list.
      "9999-12-31"
    );
    if ("errors" in parsed) continue;
    Object.assign(values, { [section]: parsed.value.value });
    if (parsed.value.provenance) {
      values.provenance[section] = parsed.value.provenance;
    }
  }
  const services = readPricesByService(input.services);
  return services ? { ...values, services } : values;
}

/* ------------------------------------------------------------------ */
/* In words                                                             */
/* ------------------------------------------------------------------ */

const decimal = (value: number) => String(value).replace(".", ",");

const tierLabel = (belowKwp: number | null) =>
  belowKwp === null ? "darüber" : `unter ${decimal(belowKwp)} kWp`;

/** Every value of a part with its German name, for the Änderungsprotokoll. */
export function describeSection(
  section: ValueSection,
  values: ValueSections
): Record<string, string> {
  const words: Record<string, string> = {};
  const add = (name: string, value: string) => {
    words[`${VALUE_SECTIONS[section].name}: ${name}`] = value;
  };
  switch (section) {
    case "labour":
      add(
        "gerechnet wird",
        values.labour.basis === "size" ? "nach Größe" : "nach Dachart"
      );
      for (const tier of values.labour.tiers) {
        add(tierLabel(tier.belowKwp), formatCents(tier.cents));
      }
      for (const roof of keysOf(values.labour.roofs)) {
        add(ROOF_TYPES[roof], formatCents(values.labour.roofs[roof]!));
      }
      break;
    case "surcharges": {
      const { boundaryKwp, steps, small, large } = values.surcharges;
      if (boundaryKwp !== null) {
        add("zweite Liste ab", `${decimal(boundaryKwp)} kWp`);
      }
      for (const step of steps) {
        add(
          `unter ${decimal(step.belowMetres)} m`,
          `× ${decimal(step.factor)}`
        );
      }
      for (const key of keysOf(small)) {
        add(SURCHARGES[key].label, formatCents(small[key]!));
      }
      for (const key of keysOf(large)) {
        add(
          `${SURCHARGES[key].label} (große Anlagen)`,
          formatCents(large[key]!)
        );
      }
      break;
    }
    case "running":
      for (const key of keysOf(values.running)) {
        add(RUNNING_COSTS[key].label, formatCents(values.running[key]!));
      }
      break;
    case "margins":
      for (const type of keysOf(CUSTOMER_TYPES)) {
        for (const group of keysOf(values.margins[type])) {
          add(
            `${CUSTOMER_TYPES[type]}, ${OFFER_GROUPS[group]}`,
            `${decimal(values.margins[type][group]!)} %`
          );
        }
      }
      break;
    case "check":
      if (values.check.hourCents !== null) {
        add("Stundensatz", formatCents(values.check.hourCents));
      }
      if (values.check.reservePercent !== null) {
        add("Mindestaufschlag", `${decimal(values.check.reservePercent)} %`);
      }
      break;
    case "partner":
      for (const scope of keysOf(values.partner.scopes)) {
        add(PARTNER_SCOPES[scope], formatCents(values.partner.scopes[scope]!));
      }
      for (const extra of values.partner.extras) {
        add(extra.label, formatCents(extra.cents));
      }
      break;
  }
  return words;
}

/** What a save changed, for `recordChanges`. */
export function sectionChanges(
  section: ValueSection,
  before: ValueSections,
  after: ValueSections
): { key: string; before: string | null; after: string | null }[] {
  const was = describeSection(section, before);
  const is = describeSection(section, after);
  const names = Array.from(new Set([...Object.keys(was), ...Object.keys(is)]));
  return names
    .map((key) => ({ key, before: was[key] ?? null, after: is[key] ?? null }))
    .filter((change) => change.before !== change.after);
}
