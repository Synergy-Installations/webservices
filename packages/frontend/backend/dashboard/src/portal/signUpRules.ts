/**
 * „Eigene Firma anlegen“: what people type and the steps of the wizard.
 * Pure, also for the browser.
 */
import { suggestSlug } from "../companies/addressRules";
import {
  type CompanyErrors,
  EMPTY_COMPANY,
  parseCompany,
} from "../platform/company";
import {
  NEW_COMPANY_KINDS,
  type NewCompanyKind,
  parseSlug,
  SLUG_LENGTH,
} from "../platform/companyRules";
import { isObject, readText } from "../platform/inputs";

/** In the words of somebody who does not know the platform. */
export const SIGN_UP_KINDS = {
  subcontractor: "Handwerk und Montage",
  business: "Kunde mit mehreren Projekten",
} as const satisfies Record<NewCompanyKind, string>;

export const SIGN_UP_FIELDS = [
  "name",
  "street",
  "postalCode",
  "city",
  "uid",
] as const;
type SignUpField = (typeof SIGN_UP_FIELDS)[number];

export type SignUpInput = Record<SignUpField, string> & {
  kind: NewCompanyKind;
};
export type SignUpErrors = Partial<Record<SignUpField | "kind", string>>;

const NEEDED: Partial<Record<SignUpField, string>> = {
  name: "Bitte den Namen der Firma eintragen.",
  street: "Bitte Straße und Hausnummer eintragen.",
  postalCode: "Bitte die Postleitzahl eintragen.",
  city: "Bitte den Ort eintragen.",
};

/** The checked input, or a German sentence for each field that is wrong. */
export function parseSignUp(
  body: unknown
): { value: SignUpInput } | { errors: SignUpErrors } {
  const input = isObject(body) ? body : {};
  const given = Object.fromEntries(
    SIGN_UP_FIELDS.map((field) => [field, input[field]])
  );
  // The same rules as for „Firmendaten“, where it can be changed later.
  const company = parseCompany({ ...EMPTY_COMPANY, ...given });
  const errors: SignUpErrors = {};
  if ("errors" in company) {
    const found: CompanyErrors = company.errors;
    for (const field of SIGN_UP_FIELDS) {
      if (found[field]) errors[field] = found[field];
    }
  }
  for (const [field, sentence] of Object.entries(NEEDED)) {
    if (!readText(input[field])) errors[field as SignUpField] = sentence;
  }
  const kind = readText(input.kind);
  if (!Object.prototype.hasOwnProperty.call(NEW_COMPANY_KINDS, kind)) {
    errors.kind = "Bitte eines davon wählen.";
  }
  if (Object.keys(errors).length || "errors" in company) return { errors };
  const { name, street, postalCode, city, uid } = company.value;
  return {
    value: {
      name,
      street,
      postalCode,
      city,
      uid,
      kind: kind as NewCompanyKind,
    },
  };
}

/**
 * Addresses to try for a company, the nicest first. It can choose another
 * one later („Adressen“); here nobody should have to think about it.
 */
export function slugsFor(name: string, random: string): string[] {
  const base = suggestSlug(name) || "firma";
  const end = base
    .slice(0, SLUG_LENGTH.max - random.length - 1)
    .replace(/-+$/, "");
  return [base, `${end}-2`, `${end}-${random}`].filter(
    (slug) => "value" in parseSlug(slug)
  );
}

/** Why somebody may not set up a company (now). */
export const SIGN_UP_REFUSALS = {
  EMAIL_NOT_CONFIRMED:
    "Bitte bestätigen Sie zuerst Ihre E-Mail-Adresse in Ihrem Konto.",
  TOO_MANY:
    "Sie haben schon so viele Firmen angelegt, wie möglich sind. Brauchen Sie noch eine? Dann schreiben Sie uns bitte.",
} as const;
export type SignUpRefusal = keyof typeof SIGN_UP_REFUSALS;

/** Steps of the wizard; everything after the first can be done later. */
export const SIGN_UP_STEPS = [
  { key: "company", name: "Firma" },
  { key: "look", name: "Aussehen" },
  { key: "people", name: "Leute" },
  { key: "plan", name: "Paket" },
] as const;
export type SignUpStep = (typeof SIGN_UP_STEPS)[number]["key"];
