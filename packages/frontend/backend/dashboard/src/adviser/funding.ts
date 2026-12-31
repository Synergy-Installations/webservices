/**
 * Funding the office knows about — pure, no database. The list starts empty.
 * The website shows only entries that are released and have not expired,
 * always with their date.
 */
import {
  formatDay,
  isDayKey,
  isObject,
  isWebAddress,
  readText,
  todayInVienna,
} from "../platform/inputs";
import { ADVISER_PRODUCTS, type AdviserProduct } from "./topics";

/** Longest texts, in characters. */
export const FUNDING_LIMITS = {
  agency: 200,
  audience: 300,
  measure: 200,
  amount: 300,
  requirements: 1000,
  combinable: 500,
  link: 500,
} as const;
type TextKey = keyof typeof FUNDING_LIMITS;

export interface FundingInput extends Record<TextKey, string> {
  /** Last day, "YYYY-MM-DD"; null if there is no deadline. */
  validUntil: string | null;
  /** Day somebody looked at the source. */
  asOf: string;
  /** Results of the Berater it is shown with. */
  products: AdviserProduct[];
  /** Checked by the office: only then the website shows it. */
  released: boolean;
}

/** What the website gets: nothing that is for the office only. */
export interface FundingInfo extends Omit<FundingInput, "released"> {
  id: string;
}

export type FundingErrors = Partial<Record<keyof FundingInput, string>>;

const REQUIRED: Partial<Record<TextKey, string>> = {
  agency: "Bitte die Stelle eintragen.",
  audience: "Bitte eintragen, für wen die Förderung ist.",
  measure: "Bitte die Maßnahme eintragen.",
  amount: "Bitte die Höhe eintragen.",
};

export function parseFunding(
  input: unknown,
  today: string = todayInVienna()
): { value: FundingInput } | { errors: FundingErrors } {
  const raw = isObject(input) ? input : {};
  const errors: FundingErrors = {};
  const texts = {} as Record<TextKey, string>;
  for (const key of Object.keys(FUNDING_LIMITS) as TextKey[]) {
    texts[key] = readText(raw[key]);
    const missing = REQUIRED[key];
    if (missing && !texts[key]) errors[key] = missing;
    if (texts[key].length > FUNDING_LIMITS[key]) {
      errors[key] = `Bitte höchstens ${FUNDING_LIMITS[key]} Zeichen.`;
    }
  }
  if (!/^https?:\/\//i.test(texts.link) || !isWebAddress(texts.link)) {
    errors.link = "Bitte die Adresse der Seite eintragen, mit https://.";
  }

  const validUntil = readText(raw.validUntil) || null;
  if (validUntil && !isDayKey(validUntil)) {
    errors.validUntil = "Bitte einen gültigen Tag eintragen.";
  }
  const asOf = readText(raw.asOf);
  if (!isDayKey(asOf)) {
    errors.asOf = "Bitte eintragen, wann Sie die Quelle angesehen haben.";
  } else if (asOf > today) {
    errors.asOf = "Der Stand darf nicht in der Zukunft liegen.";
  }
  const chosen = Array.isArray(raw.products) ? raw.products : [];
  const products = ADVISER_PRODUCTS.filter((entry) => chosen.includes(entry));
  if (!products.length) errors.products = "Bitte mindestens eines wählen.";

  if (Object.keys(errors).length) return { errors };
  return {
    value: {
      ...texts,
      validUntil,
      asOf,
      products,
      released: raw.released === true,
    },
  };
}

/** Expired entries disappear by themselves, the day after their last day. */
export const isExpired = (
  { validUntil }: Pick<FundingInput, "validUntil">,
  today: string = todayInVienna()
): boolean => validUntil !== null && validUntil < today;

/** The entries the website may show. */
export const publicFunding = (
  entries: readonly (FundingInput & { _id: unknown })[],
  today: string = todayInVienna()
): FundingInfo[] =>
  entries
    .filter((entry) => entry.released && !isExpired(entry, today))
    .map((entry) => ({
      id: String(entry._id),
      agency: entry.agency,
      audience: entry.audience,
      measure: entry.measure,
      amount: entry.amount,
      requirements: entry.requirements,
      combinable: entry.combinable,
      link: entry.link,
      validUntil: entry.validUntil,
      asOf: entry.asOf,
      products: [...entry.products],
    }));

/** German names of the fields, for the form and the Änderungsprotokoll. */
export const FUNDING_LABELS: Record<keyof FundingInput, string> = {
  agency: "Stelle",
  audience: "Für wen",
  measure: "Maßnahme",
  amount: "Höhe",
  validUntil: "Frist",
  requirements: "Voraussetzungen",
  combinable: "Kombinierbar mit",
  link: "Quelle",
  asOf: "Nachgesehen am",
  products: "Zeigen bei",
  released: "Auf der Website zeigen",
};

const PRODUCT_NAMES: Record<AdviserProduct, string> = {
  "heat-pump": "Wärmepumpe",
  storage: "Stromspeicher",
  renovation: "Sanierung",
  tariff: "Stromtarif",
};
export const FUNDING_PRODUCTS = PRODUCT_NAMES;

/** What changed, ready to read, for the Änderungsprotokoll. */
export function fundingChanges(
  before: FundingInput | null,
  after: FundingInput | null
): { key: string; before: string | null; after: string | null }[] {
  const write = (
    entry: FundingInput | null,
    key: keyof FundingInput
  ): string | null => {
    if (!entry) return null;
    const value = entry[key];
    if (typeof value === "boolean") return value ? "Ja" : "Nein";
    if (Array.isArray(value)) {
      return value.map((product) => PRODUCT_NAMES[product]).join(", ") || null;
    }
    return (isDayKey(value) ? formatDay(value) : value) || null;
  };
  return (Object.keys(FUNDING_LABELS) as (keyof FundingInput)[])
    .map((key) => ({
      key: FUNDING_LABELS[key],
      before: write(before, key),
      after: write(after, key),
    }))
    .filter((change) => change.before !== change.after);
}
