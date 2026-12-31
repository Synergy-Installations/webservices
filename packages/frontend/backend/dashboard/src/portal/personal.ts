/** What a person says about themselves (/dashboard/ich). Pure. */
import { isObject, readText } from "../platform/inputs";

export const LANGUAGES = { de: "Deutsch", en: "English" } as const;
export type Language = keyof typeof LANGUAGES;

export const isLanguage = (value: unknown): value is Language =>
  value === "de" || value === "en";

export interface PersonalProfile {
  firstName: string;
  lastName: string;
  phone: string;
  /** Null: never chosen. */
  language: Language | null;
}

export const NAME_LENGTH = 80;

export type ProfileErrors = Partial<Record<keyof PersonalProfile, string>>;

/** Only what is sent changes. */
export function parseProfile(
  body: unknown
): { value: Partial<PersonalProfile> } | { errors: ProfileErrors } {
  if (!isObject(body)) return { errors: { firstName: "Bitte ausfüllen." } };
  const value: Partial<PersonalProfile> = {};
  const errors: ProfileErrors = {};
  for (const key of ["firstName", "lastName"] as const) {
    if (body[key] === undefined) continue;
    const name = readText(body[key]);
    if (!name) {
      errors[key] =
        key === "firstName"
          ? "Bitte den Vornamen eintragen."
          : "Bitte den Nachnamen eintragen.";
    } else if (name.length > NAME_LENGTH) {
      errors[key] = `Bitte höchstens ${NAME_LENGTH} Zeichen.`;
    } else value[key] = name;
  }
  if (body.phone !== undefined) {
    const phone = readText(body.phone);
    if (phone && !/^\+?[\d\s()/.-]{5,30}$/.test(phone)) {
      errors.phone =
        "Bitte eine Telefonnummer eintragen, zum Beispiel +43 660 1234567.";
    } else value.phone = phone;
  }
  if (body.language !== undefined) {
    if (isLanguage(body.language)) value.language = body.language;
    else errors.language = "Bitte eine Sprache wählen.";
  }
  return Object.keys(errors).length ? { errors } : { value };
}
