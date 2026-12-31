/**
 * Umsatzsteuer on what the operator charges for the dashboard, and the
 * invoice data it depends on. Pure, also for the browser.
 *
 * The operator sells from Austria, and only to companies:
 * - Austria: with tax;
 * - EU with a number that VIES confirmed: without, the customer owes it
 *   (Reverse Charge), and the invoice has to say so;
 * - EU without a confirmed number: with tax;
 * - anywhere else: without, not taxable in Austria.
 *
 * To be checked by the tax adviser (docs/abos.md).
 */
import { isEmail, isObject, readText } from "../platform/inputs";
import { percentOf } from "../platform/money";

export const SELLER_COUNTRY = "AT";

/** ISO codes. Greece writes EL in front of its numbers. */
export const EU_COUNTRIES = [
  ..."AT BE BG CY CZ DE DK EE ES FI FR GR HR HU".split(" "),
  ..."IE IT LT LU LV MT NL PL PT RO SE SI SK".split(" "),
] as readonly string[];

/** Every country Stripe knows an address for. */
export const COUNTRIES: readonly string[] =
  `AC AD AE AF AG AI AL AM AO AQ AR AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ
  BL BM BN BO BQ BR BS BT BV BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CV CW
  CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FO FR GA GB GD GE GF GG
  GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IS
  IT JE JM JO JP KE KG KH KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY
  MA MC MD ME MF MG MK ML MM MN MO MQ MR MS MT MU MV MW MX MY MZ NA NC NE NG NI
  NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PY QA RE RO RS RU RW
  SA SB SC SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SZ TA TC TD TF TG TH TJ
  TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VN VU WF WS XK YE YT
  ZA ZM ZW`
    .split(/\s+/)
    .filter(Boolean);

export const isEuCountry = (country: string): boolean =>
  EU_COUNTRIES.includes(country);

export const vatPrefix = (country: string): string =>
  country === "GR" ? "EL" : country;

/* ------------------------------------------------------------------ */
/* UID                                                                  */
/* ------------------------------------------------------------------ */

/** Without spaces and dots, in capital letters. */
export const readUid = (value: unknown): string =>
  readText(value)
    .toUpperCase()
    .replace(/[\s.\-/]/g, "");

/** Does it look like a number of this country? Not whether it exists. */
export function uidProblem(uid: string, country: string): string | null {
  if (!uid) return null;
  if (!isEuCountry(country)) {
    // Numbers of other countries have their own forms.
    return /^[A-Z0-9]{4,20}$/.test(uid) ? null : "Diese Nummer stimmt nicht.";
  }
  const prefix = vatPrefix(country);
  if (country === "AT") {
    return /^ATU\d{8}$/.test(uid)
      ? null
      : "Eine österreichische UID beginnt mit ATU und hat danach 8 Ziffern.";
  }
  return new RegExp(`^${prefix}[A-Z0-9+*]{2,12}$`).test(uid)
    ? null
    : `Die UID muss mit ${prefix} beginnen und ohne Leerzeichen stehen.`;
}

/**
 * - "none": no number, or none that has to be checked;
 * - "pending": VIES did not answer yet, tried again every day;
 * - "valid" / "invalid": what VIES said.
 */
export type UidState = "none" | "pending" | "valid" | "invalid";

export interface UidCheck {
  state: UidState;
  /** What was asked for; another number has to be asked again. */
  uid: string;
  checkedAt: string | null;
  /** Proof for the tax office; only with an own number in the request. */
  requestId: string;
  /** As VIES knows the company; some countries do not say. */
  name: string;
}

export const NO_UID_CHECK: UidCheck = {
  state: "none",
  uid: "",
  checkedAt: null,
  requestId: "",
  name: "",
};

/** Is asking VIES of any use? For Austria the tax is the same either way. */
export const needsUidCheck = (country: string, uid: string): boolean =>
  !!uid && isEuCountry(country) && country !== SELLER_COUNTRY;

/* ------------------------------------------------------------------ */
/* Tax                                                                  */
/* ------------------------------------------------------------------ */

export type TaxCase =
  | "domestic"
  | "reverseCharge"
  | "euWithTax"
  | "thirdCountry";

export function taxCase(country: string, uidState: UidState): TaxCase {
  if (country === SELLER_COUNTRY) return "domestic";
  if (!isEuCountry(country)) return "thirdCountry";
  return uidState === "valid" ? "reverseCharge" : "euWithTax";
}

export const isTaxed = (kind: TaxCase): boolean =>
  kind === "domestic" || kind === "euWithTax";

/** Texts and rate of the operator (platform/features/billing.ts). */
export interface TaxSettings {
  taxPercent: number;
  reverseChargeNote: string;
  thirdCountryNote: string;
}

export interface InvoiceTax {
  kind: TaxCase;
  percent: number;
  /** Has to stand on the invoice; "" if nothing has to. */
  note: string;
}

export function taxFor(
  country: string,
  uidState: UidState,
  settings: TaxSettings
): InvoiceTax {
  const kind = taxCase(country, uidState);
  return {
    kind,
    percent: isTaxed(kind) ? settings.taxPercent : 0,
    note:
      kind === "reverseCharge"
        ? settings.reverseChargeNote
        : kind === "thirdCountry"
          ? settings.thirdCountryNote
          : "",
  };
}

export interface TaxedAmount {
  netCents: number;
  taxCents: number;
  grossCents: number;
}

export function withTax(netCents: number, percent: number): TaxedAmount {
  const taxCents = percentOf(netCents, percent);
  return { netCents, taxCents, grossCents: netCents + taxCents };
}

/* ------------------------------------------------------------------ */
/* Invoice data                                                         */
/* ------------------------------------------------------------------ */

export const INVOICE_FIELDS = {
  company: { label: "Firma", maxLength: 120, required: true },
  street: { label: "Straße und Hausnummer", maxLength: 120, required: true },
  postalCode: { label: "PLZ", maxLength: 12, required: true },
  city: { label: "Ort", maxLength: 80, required: true },
  country: { label: "Land", maxLength: 2, required: true },
  uid: { label: "UID-Nummer", maxLength: 24, required: false },
  email: { label: "E-Mail für Rechnungen", maxLength: 200, required: true },
} as const;
export type InvoiceField = keyof typeof INVOICE_FIELDS;
export type InvoiceData = Record<InvoiceField, string>;
export type InvoiceDataErrors = Partial<Record<InvoiceField, string>>;

export const NO_INVOICE_DATA: InvoiceData = {
  company: "",
  street: "",
  postalCode: "",
  city: "",
  country: SELLER_COUNTRY,
  uid: "",
  email: "",
};

export function parseInvoiceData(
  body: unknown
): { value: InvoiceData } | { errors: InvoiceDataErrors } {
  const input = isObject(body) ? body : {};
  const errors: InvoiceDataErrors = {};
  const value = { ...NO_INVOICE_DATA };
  for (const field of Object.keys(INVOICE_FIELDS) as InvoiceField[]) {
    const { maxLength, required } = INVOICE_FIELDS[field];
    value[field] =
      field === "uid"
        ? readUid(input.uid)
        : field === "country"
          ? readText(input.country).toUpperCase()
          : readText(input[field]);
    if (required && !value[field]) errors[field] = "Bitte ausfüllen.";
    else if (value[field].length > maxLength) {
      errors[field] = `Höchstens ${maxLength} Zeichen.`;
    }
  }
  if (!errors.country && !COUNTRIES.includes(value.country)) {
    errors.country = "Bitte ein Land wählen.";
  }
  if (!errors.email && !isEmail(value.email)) {
    errors.email = "Bitte eine E-Mail-Adresse eintragen.";
  }
  if (!errors.uid && !errors.country) {
    const problem = uidProblem(value.uid, value.country);
    if (problem) errors.uid = problem;
  }
  return Object.keys(errors).length ? { errors } : { value };
}

export const isInvoiceDataComplete = (data: InvoiceData): boolean =>
  "value" in parseInvoiceData(data);
