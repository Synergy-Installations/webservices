/**
 * Data of the company for the letterhead and the footer of PDFs: names and
 * checks, pure. Everything may stay empty; nothing of it stands in the code,
 * the office fills it in on the settings page (companyStore.ts).
 */

import { isLanguage } from "../portal/personal";
import { isEmail, isObject, isWebAddress, readText } from "./inputs";

export const COMPANY_FIELDS = {
  name: { label: "Name der Firma", maxLength: 120 },
  street: { label: "Straße und Hausnummer", maxLength: 120 },
  postalCode: { label: "Postleitzahl", maxLength: 10 },
  city: { label: "Ort", maxLength: 80 },
  phone: { label: "Telefon", maxLength: 40 },
  email: { label: "E-Mail", maxLength: 120 },
  web: { label: "Website", maxLength: 120 },
  uid: { label: "UID-Nummer", maxLength: 20 },
  registerNumber: { label: "Firmenbuchnummer", maxLength: 40 },
  registerCourt: { label: "Firmenbuchgericht", maxLength: 80 },
  bank: { label: "Bank", maxLength: 80 },
  iban: { label: "IBAN", maxLength: 42 },
  bic: { label: "BIC", maxLength: 11 },
  logo: { label: "Logo", maxLength: 200 },
  /** Of the dashboard and its mails, for whoever chose none. Empty: German. */
  language: { label: "Sprache", maxLength: 2 },
} as const;

export type CompanyField = keyof typeof COMPANY_FIELDS;
export type Company = Record<CompanyField, string>;
export type CompanyErrors = Partial<Record<CompanyField, string>>;

const FIELD_NAMES = Object.keys(COMPANY_FIELDS) as CompanyField[];

export const EMPTY_COMPANY = Object.fromEntries(
  FIELD_NAMES.map((field) => [field, ""])
) as Company;

/**
 * Logos for white paper, in apps/frontend/public. Only these can be chosen,
 * so a PDF never loads an address someone typed.
 */
export const COMPANY_LOGOS = [
  { path: "", label: "Ohne Logo" },
  { path: "/brand/synergie-logo-farbe.svg", label: "Logo in Farbe" },
  { path: "/brand/synergie-logo-schwarz.svg", label: "Logo in Schwarz" },
  { path: "/brand/synergie-symbol-farbe.svg", label: "Nur das Zeichen" },
] as const;

export const isCompanyLogo = (path: string): boolean =>
  COMPANY_LOGOS.some((logo) => logo.path === path);

/** Check digits of an IBAN (ISO 7064, modulo 97). */
function isIban(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  // Austria: always 20 characters.
  if (iban.startsWith("AT") && iban.length !== 20) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (let i = 0; i < moved.length; i++) {
    const digits = parseInt(moved[i], 36).toString();
    rest = Number(`${rest}${digits}`) % 97;
  }
  return rest === 1;
}

/** „AT61 1904 3002 3457 3201“ */
export const formatIban = (iban: string): string =>
  iban.replace(/(.{4})(?=.)/g, "$1 ");

/** Stored data as the forms and PDFs use it: every field a text. */
export function readCompany(stored: unknown): Company {
  const values = (stored ?? {}) as Record<string, unknown>;
  const company = { ...EMPTY_COMPANY };
  for (const field of FIELD_NAMES) {
    const value = values[field];
    if (typeof value === "string") company[field] = value;
  }
  if (!isCompanyLogo(company.logo)) company.logo = "";
  if (!isLanguage(company.language)) company.language = "";
  return company;
}

/** The checked data, or a German sentence for each field that is wrong. */
export function parseCompany(
  body: unknown
): { value: Company } | { errors: CompanyErrors } {
  const input = isObject(body) ? body : {};
  const value = { ...EMPTY_COMPANY };
  const errors: CompanyErrors = {};
  for (const field of FIELD_NAMES) {
    const text = readText(input[field]).replace(/\s+/g, " ");
    if (text.length > COMPANY_FIELDS[field].maxLength) {
      errors[field] =
        `Bitte höchstens ${COMPANY_FIELDS[field].maxLength} Zeichen.`;
    }
    value[field] = text;
  }
  value.iban = value.iban.replace(/\s/g, "").toUpperCase();
  value.bic = value.bic.replace(/\s/g, "").toUpperCase();
  value.uid = value.uid.replace(/\s/g, "").toUpperCase();

  if (value.email && !isEmail(value.email)) {
    errors.email = "Das ist keine richtige E-Mail-Adresse.";
  }
  if (value.web && !isWebAddress(value.web)) {
    errors.web = "Das ist keine richtige Internetadresse.";
  }
  if (value.uid && !/^[A-Z]{2}[A-Z0-9]{8,12}$/.test(value.uid)) {
    errors.uid = "Die UID-Nummer sieht so aus: ATU12345678.";
  }
  if (value.iban && !isIban(value.iban)) {
    errors.iban = "Diese IBAN stimmt nicht. Bitte noch einmal prüfen.";
  }
  if (value.bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(value.bic)) {
    errors.bic = "Der BIC hat 8 oder 11 Zeichen.";
  }
  if (!isCompanyLogo(value.logo)) {
    errors.logo = "Bitte ein Logo aus der Liste wählen.";
  }
  if (value.language && !isLanguage(value.language)) {
    errors.language = "Bitte eine Sprache aus der Liste wählen.";
  }
  return Object.keys(errors).length ? { errors } : { value };
}

/** Before and after for the Änderungsprotokoll. */
export const companyChanges = (before: Company, after: Company) =>
  FIELD_NAMES.map((field) => ({
    key: COMPANY_FIELDS[field].label,
    before: before[field] || null,
    after: after[field] || null,
  }));
