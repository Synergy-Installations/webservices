/**
 * What holds for all questionnaires of a company: on which websites they may
 * stand, and where its data protection page is. A part of the settings
 * (builder/setupParts.ts). Pure.
 */
import type { NamedChange } from "../platform/features";
import { isObject, readText } from "../platform/inputs";
import { MAX_WEBSITES, websiteOrigin } from "./embed";
import { isHttpsAddress } from "./publishCheck";

export interface FormSettings {
  /** Origins, „https://www.example.com“. */
  websites: string[];
  privacyUrl: string;
}

/** Empty ones stay: the place says which field an error belongs to. */
const websitesIn = (value: unknown): string[] =>
  isObject(value) && Array.isArray(value.websites)
    ? value.websites.map(readText)
    : [];

export const readFormSettings = (stored: unknown): FormSettings => {
  const privacyUrl = isObject(stored) ? readText(stored.privacyUrl) : "";
  return {
    websites: Array.from(
      new Set(
        websitesIn(stored)
          .map(websiteOrigin)
          .filter((origin): origin is string => origin !== null)
      )
    ).slice(0, MAX_WEBSITES),
    privacyUrl: isHttpsAddress(privacyUrl) ? privacyUrl : "",
  };
};

export function parseFormSettings(
  body: unknown
): { value: FormSettings } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const websites = websitesIn(body);
  if (websites.filter(Boolean).length > MAX_WEBSITES) {
    errors.websites = `Bitte höchstens ${MAX_WEBSITES} Websites.`;
  }
  websites.forEach((website, index) => {
    if (website && !websiteOrigin(website)) {
      errors[`websites.${index}`] =
        "Bitte eine Adresse wie www.example.com eintragen.";
    }
  });
  const typed = isObject(body) ? readText(body.privacyUrl) : "";
  const privacyUrl =
    typed && !/^[a-z]+:\/\//i.test(typed) ? `https://${typed}` : typed;
  if (privacyUrl && (!isHttpsAddress(privacyUrl) || privacyUrl.length > 500)) {
    errors.privacyUrl =
      "Bitte eine Adresse eintragen, die mit https:// beginnt.";
  }
  return Object.keys(errors).length
    ? { errors }
    : { value: readFormSettings({ websites, privacyUrl }) };
}

export const formSettingChanges = (
  before: FormSettings,
  after: FormSettings
): NamedChange[] =>
  [
    {
      key: "Websites für Fragebögen",
      before: before.websites.join(", ") || null,
      after: after.websites.join(", ") || null,
    },
    {
      key: "Datenschutzseite",
      before: before.privacyUrl || null,
      after: after.privacyUrl || null,
    },
  ].filter(({ before: old, after: now }) => old !== now);
