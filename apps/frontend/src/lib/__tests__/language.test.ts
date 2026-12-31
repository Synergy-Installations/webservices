/**
 * The rule of the two languages: every German text of the dashboard goes
 * through `t` where it is shown and has its English in the catalogue
 * (packages/frontend/backend/dashboard/src/language/en). What to do when a
 * test fails here: docs/dashboard-erweitern.md, „Zwei Sprachen“.
 */
import { describe, expect, it, vi } from "vitest";
import {
  allEntries,
  allTexts,
  type PlacedText,
  withoutHint,
} from "./catalogue";
import {
  GERMAN_BACKEND,
  GERMAN_PAGES,
  GERMAN_ROUTES,
  OWN_NAMES,
  STANDARD_TEXTS,
  TECHNICAL,
  whyGerman,
} from "./germanOnly";
import { APP, codeOf, pathTo, short, sourcesIn, UI } from "./sources";
import { HOLE } from "./texts";

// Reads every file of the dashboard: slow while other checks run.
vi.setConfig({ testTimeout: 30_000 });

const found = allTexts();
const entries = allEntries();
const known = new Set(entries.map(({ german }) => german));

const LISTS = {
  pages: GERMAN_PAGES,
  backend: GERMAN_BACKEND,
  routes: GERMAN_ROUTES,
};
const FOLDERS = {
  pages: "ui/src/dashboard/",
  backend: "backend/dashboard/src/",
  routes: "api/dashboard/",
};

const mayStayGerman = (side: keyof typeof LISTS, text: PlacedText): boolean =>
  !!whyGerman(LISTS[side], text) ||
  TECHNICAL.includes(text.text) ||
  OWN_NAMES.includes(text.text) ||
  (text.file.startsWith("builder/") && STANDARD_TEXTS.includes(text.text));

const texts = (Object.keys(found) as (keyof typeof LISTS)[]).flatMap((side) =>
  found[side]
    .filter((text) => !mayStayGerman(side, text))
    .map((text) => ({ ...text, place: `${FOLDERS[side]}${text.file}` }))
);

const at = ({ place, line, text }: (typeof texts)[number]): string =>
  `${place}:${line} „${text}“`;

describe("texts of the dashboard", () => {
  it("finds them at all", () => {
    expect(texts.length).toBeGreaterThan(5000);
  });

  it("puts every German text of a page into t()", () => {
    expect(texts.filter(({ kind }) => kind === "page").map(at)).toEqual([]);
  });

  it("has the English of every text, in language/en/pages or language/en/server", () => {
    expect(texts.filter(({ text }) => !known.has(text)).map(at)).toEqual([]);
  });

  it("has no English for texts that are gone", () => {
    const used = new Set(
      texts.flatMap(({ text }) => [text, withoutHint(text)])
    );
    expect(
      entries
        .filter(
          ({ german }) => !used.has(german) && !used.has(withoutHint(german))
        )
        .map(({ file, german }) => `${file} „${german}“`)
    ).toEqual([]);
  });
});

describe("the English catalogue", () => {
  it("has each text once", () => {
    const files = new Map<string, string[]>();
    for (const { german, file } of entries) {
      files.set(german, [...(files.get(german) ?? []), file]);
    }
    expect(Array.from(files).filter(([, places]) => places.length > 1)).toEqual(
      []
    );
  });

  it("keeps in pages/ what pages show, in server/ what only the server says", () => {
    const onPages = new Set(
      texts.filter(({ side }) => side === "page").map(({ text }) => text)
    );
    expect(
      entries
        .filter(
          ({ file, german }) =>
            file.startsWith("server/") && onPages.has(german)
        )
        .map(({ german }) => german)
    ).toEqual([]);
  });

  it("uses every value of a sentence, and none that is not there", () => {
    const wrong = entries.filter(({ german, english }) => {
      const places = german.split(HOLE).length - 1;
      const used = Array.from(
        english.matchAll(/\{(\d*)[tdl]?(?:#[^}]+)?\}/g),
        (match, index) => (match[1] ? Number(match[1]) : index + 1)
      );
      const isMixed =
        /\{\d+[tdl]?/.test(english) && /\{[tdl]?(?:#[^}]+)?\}/.test(english);
      return (
        isMixed ||
        used.some((place) => place < 1 || place > places) ||
        new Set(used).size !== places
      );
    });
    expect(
      wrong.map(({ german, english }) => `${german} → ${english}`)
    ).toEqual([]);
  });

  it("is English: no German letters, quotation marks or spaces at the ends", () => {
    // Names of the program and of what stays German.
    const allowed =
      /Prüfbefund|Fertigmeldung|Firmenbuch|\{[A-Za-zäöüß ]+\}|“[^”]*”/g;
    expect(
      entries
        .filter(
          ({ german, english }) =>
            !english ||
            english !== english.trim() ||
            german !== german.trim() ||
            /[äöüÄÖÜß„]/.test(english.replace(allowed, ""))
        )
        .map(({ german, english }) => `${german} → ${english}`)
    ).toEqual([]);
  });
});

describe("where the language of the page is known", () => {
  // `useT` reads a context: a component without "use client" has none.
  it("uses useT() only in the browser part", () => {
    const isClient = (file: string) =>
      /^\s*["']use client["']/.test(codeOf(file));
    const usesT = (file: string) =>
      file.startsWith(UI) &&
      !file.endsWith("shared/language/useT.ts") &&
      /\buseT\(\)/.test(codeOf(file));
    const ways = sourcesIn(`${APP}/app`)
      .filter((file) => !isClient(file))
      .map((file) =>
        pathTo(file, (other) => !isClient(other) && usesT(other), isClient)
      )
      .filter(Boolean);
    expect(ways).toEqual([]);
  });

  it("loads the English words only on English pages", () => {
    const isEnglish = (file: string) =>
      /language\/en\/|shared\/language\/EnglishWords/.test(file);
    // `next/dynamic` with import() is the one place, in LanguageProvider.
    const ways = sourcesIn(UI)
      .filter((file) => !isEnglish(file) && /\.tsx$/.test(file))
      .filter((file) =>
        /import[^(;]*from\s*["'][^"']*(language\/en\/|EnglishWords)/.test(
          codeOf(file)
        )
      )
      .map(short);
    expect(ways).toEqual([]);
  });
});
