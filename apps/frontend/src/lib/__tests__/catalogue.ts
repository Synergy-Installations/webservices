/**
 * Compares the texts in the code with the English catalogue, for
 * language.test.ts.
 */
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { FOR_CLAUDE } from "./germanOnly";
import { APP, BACKEND, sourcesIn, textOf, UI } from "./sources";
import { type FoundText, hasWords, isGerman, textsIn } from "./texts";

const PAGES = join(UI, "dashboard");
/** Shared with the website, or before the dashboard: named „../app/…“. */
const BESIDE_PAGES = ["assistant", "app", "shared/montage"].map((name) =>
  join(UI, name)
);
const ROUTES = join(APP, "app/[locale]/api/dashboard");
const ENGLISH = join(BACKEND, "language/en");

export interface PlacedText extends FoundText {
  /** Below the folder it belongs to. */
  file: string;
  /** „page“: only pages show it. „server“: only there. */
  side: "page" | "server";
}

export const wordsOf = (text: string): string[] =>
  text.match(/[A-Za-zÄÖÜäöüß]{3,}/g) ?? [];

/**
 * Words that stand in German sentences of the catalogue and in no English
 * one: a text with one of them is German, however short it is.
 */
export const germanWords = (): Set<string> => {
  const entries = allEntries();
  const english = new Set(
    entries.flatMap(({ english }) => wordsOf(english.toLowerCase()))
  );
  return new Set(
    entries
      .flatMap(({ german }) => wordsOf(german))
      .filter((word) => !english.has(word.toLowerCase()))
  );
};

/** Addresses, names of files, HTML, classes of CSS, names in the code. */
const FOR_PROGRAMS =
  /[<>]|^(\{\})?[/?]|^https?:|\.(pdf|csv|zip|jpg)$|\b(max|min)-\w|^[a-z]+[A-Z]|^[\w.{}-]+$|^PRODID/;

const read = (
  folder: string,
  side: PlacedText["side"],
  isText: (text: string) => boolean,
  inside = folder
): PlacedText[] =>
  sourcesIn(inside).flatMap((path) => {
    const file = relative(folder, path);
    const isForClaude = side === "server" && FOR_CLAUDE.test(file);
    return textsIn(path, textOf(path), isText, isForClaude).map((found) => ({
      ...found,
      file,
      side,
    }));
  });

/** Everything pages, the backend and the routes can say. */
export function allTexts(): Record<
  "pages" | "backend" | "routes",
  PlacedText[]
> {
  const german = germanWords();
  const isText = (text: string) =>
    isGerman(text) ||
    // „erledigt“, „mindestens“: a word that only German sentences have.
    (/^(\{\} )?[a-zäöüß]{3,}$/.test(text) &&
      german.has(text.replace("{} ", ""))) ||
    (hasWords(text) &&
      !FOR_PROGRAMS.test(text) &&
      wordsOf(text).some((word) => german.has(word)));
  return {
    pages: [PAGES, ...BESIDE_PAGES].flatMap((folder) =>
      read(PAGES, "page", isText, folder)
    ),
    backend: read(BACKEND, "server", isText),
    routes: read(ROUTES, "server", isText),
  };
}

export interface Entry {
  german: string;
  english: string;
  /** e.g. „pages/billing.json“ */
  file: string;
}

export const allEntries = (): Entry[] =>
  ["pages", "server"].flatMap((side) =>
    readdirSync(join(ENGLISH, side)).flatMap((name) =>
      Object.entries(
        JSON.parse(readFileSync(join(ENGLISH, side, name), "utf8")) as Record<
          string,
          string
        >
      ).map(([german, english]) => ({
        german,
        english,
        file: `${side}/${basename(name)}`,
      }))
    )
  );

/** „Anlage#Datei“ → „Anlage“ */
export const withoutHint = (key: string): string =>
  key.replace(/#[^#{}\s]+$/, "");
