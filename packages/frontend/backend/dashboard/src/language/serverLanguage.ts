/**
 * The language of the request that is running. Server only: the browser
 * bundle fails on `node:async_hooks`, on purpose.
 *
 * The wrappers of the routes (api/dashboard/_company.ts) read it from the
 * address and open the frame. Without a frame everything stays German.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { pageTexts } from "./en/pages";
import { serverTexts } from "./en/server";
import type { Language } from "../portal/personal";
import { asWritten, translator, type Translate } from "./translate";

/** One store for all bundles of a server, like the frame of the company. */
const KEY = Symbol.for("synergie.dashboardLanguage");
const holder = globalThis as {
  [KEY]?: AsyncLocalStorage<Language>;
};
const running = (holder[KEY] ??= new AsyncLocalStorage<Language>());

export const runInLanguage = <T>(language: Language, run: () => T): T =>
  running.run(language, run);

export const currentLanguage = (): Language => running.getStore() ?? "de";

let english: Translate | undefined;

/** For a text to somebody whose language is known, e.g. a mail. */
export const wordsIn = (language: Language): Translate =>
  language === "en"
    ? (english ??= translator({ ...pageTexts, ...serverTexts }))
    : asWritten;

/**
 * Our own words inside something the server puts together with the words of
 * people („Schritt ohne Titel“ in the search). Everything else is translated
 * where it is shown. Never for what is stored.
 */
export const say: Translate = Object.assign(
  (text: any, hint?: string) => wordsIn(currentLanguage())(text, hint),
  { all: (names: any) => wordsIn(currentLanguage()).all(names) }
) as Translate;
