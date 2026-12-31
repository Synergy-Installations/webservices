/** The languages of the dashboard and their place in the address. Pure. */
import type { Language } from "../portal/personal";

/** As in the address: `/at-AT/dashboard`, `/en/dashboard`. */
export const LOCALES = { de: "at-AT", en: "en" } as const satisfies Record<
  Language,
  string
>;

export const languageOfLocale = (locale: string | undefined): Language =>
  locale === LOCALES.en ? "en" : "de";

/** „/en/api/dashboard/me“ → en; without a language in front: German. */
export const languageOfPath = (path: string): Language =>
  /^\/en(?=\/|$)/.test(path) ? "en" : "de";

/**
 * The same address in another language, if it names one. With or without
 * „https://…“ in front.
 */
export const inLanguage = (address: string, language: Language): string =>
  address.replace(
    /^(https?:\/\/[^/?#]+)?\/(at-AT|en)(?=[/?#]|$)/,
    (_, origin: string | undefined) => `${origin ?? ""}/${LOCALES[language]}`
  );

/**
 * „/api/…“ with the language of the page in front, so that the answer comes
 * in it too. A link to a file does not need it: the middleware adds the
 * language the person was last in.
 */
export const apiPath = (path: string): string =>
  typeof window === "undefined"
    ? path
    : `/${LOCALES[languageOfPath(window.location.pathname)]}${path}`;
