/**
 * German texts in other words. The German text stands in the code and is the
 * key: `t("Firma schließen")`, `` t(`Noch ${days} Tage`) ``. In German `t`
 * gives back what it got. In English it looks into the catalogue
 * (language/en/), where a sentence with values in it stands as a pattern:
 *
 *   "Noch {} Tage": "{} days left"
 *   "{} bis {}": "{1} to {2}"            by number, for another order
 *   "Status: {}": "Status: {1t}"         the value is a text of the code too
 *   "Grenze {}": "Limit {1t#Platz}"      and has two meanings, see `hint`
 *   "Es fehlt: {}": "Missing: {1l}"      a list of texts of the code
 *   "Fällig am {}": "Due on {1d}"        a day with its name in words
 *
 * So whole sentences made by a function or by the server find their words
 * too. What people wrote themselves never goes through `t`, and what a
 * placeholder caught stays as it is, unless the pattern says otherwise.
 * Pure.
 */
import { translateDays } from "./days";

export type Catalogue = Readonly<Record<string, string>>;

/**
 * `hint` tells two meanings of one German word apart: `t("Anlage", "Datei")`
 * looks for "Anlage#Datei" first.
 */
export interface Translate {
  <T extends string | null | undefined>(
    text: T,
    hint?: string
  ): T extends string ? string : T;
  /** Names of ours by their key, for a choice: `t.all(OFFER_STATUS)`. */
  all<K extends string>(names: Readonly<Record<K, string>>): Record<K, string>;
  /** The same as pairs of key and name. */
  all<K>(names: readonly (readonly [K, string])[]): [K, string][];
}

/** German: every text stays what it is, without looking anything up. */
export const asWritten: Translate = Object.assign((text: unknown) => text, {
  all: (names: unknown) => names,
}) as Translate;

/** What people can type over: translated only while it is still our word. */
export const ourWords = (
  text: string,
  ours: Readonly<Record<string, string>> | readonly string[],
  t: Translate
): string => (Object.values(ours).includes(text) ? t(text) : text);

/** „2 ohne Preis, 1 noch nicht geprüft“: a list of ours, part by part. */
export const eachOf = (list: string, t: Translate): string =>
  list
    .split(", ")
    .map((part) => t(part))
    .join(", ");

const HOLE = "{}";
/** Between the texts of one line. */
const PARTS = " · ";
/** In the English text: `{}`, `{2}`, `{1t}`, `{1t#Hinweis}`. */
const PLACE = /\{(\d*)([tdl]?)(?:#([^}]+))?\}/g;
/** Texts and beginnings remembered at most. */
const MANY = 4000;
/** Patterns are sorted by so many letters of their beginning. */
const START = 4;

interface Pattern {
  key: string;
  english: string;
  matcher: RegExp;
  /** How many letters are fixed: the more, the closer. */
  fixed: number;
  holes: number;
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function toPattern(key: string, english: string): Pattern {
  const pieces = key.split(HOLE);
  return {
    key,
    english,
    matcher: new RegExp(`^${pieces.map(escaped).join("([\\s\\S]*?)")}$`),
    fixed: key.length - HOLE.length * (pieces.length - 1),
    holes: pieces.length - 1,
  };
}

/** The closest pattern first; the same order whatever file it stands in. */
const byCloseness = (a: Pattern, b: Pattern): number =>
  b.fixed - a.fixed ||
  a.holes - b.holes ||
  (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

export function translator(catalogue: Catalogue): Translate {
  const texts = new Map<string, string>();
  const patterns = new Map<string, Pattern[]>();
  /** Those that begin with a value, or nearly. */
  const open: Pattern[] = [];
  for (const [key, english] of Object.entries(catalogue)) {
    const at = key.indexOf(HOLE);
    if (at < 0) {
      texts.set(key, english);
      continue;
    }
    const pattern = toPattern(key, english);
    const start = key.slice(0, START);
    if (at < START) open.push(pattern);
    else if (patterns.has(start)) patterns.get(start)!.push(pattern);
    else patterns.set(start, [pattern]);
  }

  const sorted = new Map<string, Pattern[]>();
  const patternsFor = (text: string): Pattern[] => {
    const start = text.slice(0, START);
    const own = patterns.get(start);
    const name = own ? start : "";
    if (!sorted.has(name)) {
      sorted.set(name, [...(own ?? []), ...open].sort(byCloseness));
    }
    return sorted.get(name)!;
  };

  const fill = (english: string, values: string[]): string => {
    let next = 0;
    // Once over the English text only: „{“ in a name is just a sign.
    return english.replace(
      PLACE,
      (_whole, place: string, how: string, hint?: string) => {
        const value = values[place ? Number(place) - 1 : next++] ?? "";
        if (how === "t") return translate(value, hint);
        if (how === "l") return eachOf(value, result);
        return how === "d" ? translateDays(value) : value;
      }
    );
  };

  /**
   * „Hilfe: Anfragen“ fits „Hilfe: {}“ and „{}: Anfragen“. Surely meant is
   * the pattern whose values are known texts too, or only numbers.
   */
  const isSure = (english: string, values: string[]): boolean => {
    let next = 0;
    let isKnown = true;
    english.replace(PLACE, (whole, place: string, how: string) => {
      const value = values[place ? Number(place) - 1 : next++] ?? "";
      isKnown &&=
        !/[A-Za-zÄÖÜäöüß]/.test(value) ||
        (how === "t" && isOurs(value)) ||
        (how === "l" && value.split(", ").every(isOurs));
      return whole;
    });
    return isKnown;
  };

  const isOurs = (text: string): boolean =>
    texts.has(text) ||
    patternsFor(text).some(({ matcher, english }) => {
      const values = matcher.exec(text)?.slice(1);
      return !!values && isSure(english, values);
    });

  /** „Projekt, Text · in der Suche“: several texts of ours in one line. */
  const inPieces = (text: string): string | null => {
    if (text.includes(PARTS)) {
      return text
        .split(PARTS)
        .map((part) => translate(part))
        .join(PARTS);
    }
    return text.includes(", ") && text.split(", ").every(isOurs)
      ? eachOf(text, result)
      : null;
  };

  function lookUp(text: string): string {
    const exact = texts.get(text);
    if (exact !== undefined) return exact;
    let closest: { key: string; filled: string } | undefined;
    for (const { key, matcher, english } of patternsFor(text)) {
      const values = matcher.exec(text)?.slice(1);
      if (!values) continue;
      if (isSure(english, values)) return fill(english, values);
      closest ??= { key, filled: fill(english, values) };
    }
    if (closest?.key.includes(PARTS)) return closest.filled;
    return inPieces(text) ?? closest?.filled ?? translateDays(text);
  }

  const known = new Map<string, string>();
  function translate(text: string, hint?: string): string {
    const withHint = hint && texts.get(`${text}#${hint}`);
    if (withHint) return withHint;
    const before = known.get(text);
    if (before !== undefined) return before;
    // „ (fest)“ after another word: only the words are in the catalogue.
    const words = text.trim();
    const english =
      words === text ? lookUp(text) : text.replace(words, () => lookUp(words));
    if (known.size >= MANY) known.clear();
    known.set(text, english);
    return english;
  }

  const result = Object.assign(
    (text: string | null | undefined, hint?: string) =>
      text ? translate(text, hint) : text,
    {
      all: (names: Record<string, string> | [unknown, string][]) =>
        Array.isArray(names)
          ? names.map(([key, name]) => [key, translate(name)])
          : Object.fromEntries(
              Object.entries(names).map(([key, name]) => [key, translate(name)])
            ),
    }
  ) as Translate;
  return result;
}
