/**
 * German texts in other words. The German text stands in the code and is the
 * key: `t("Firma schließen")`, `` t(`Noch ${days} Tage`) ``. In German `t`
 * gives back what it got. In English it looks into the catalogue
 * (language/en/), where a sentence with values in it stands as a pattern:
 *
 *   "Noch {} Tage": "{} days left"
 *   "{} bis {}": "{1} to {2}"            by number, for another order
 *   "Status: {}": "Status: {1t}"         the value is a text of the code too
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

const HOLE = "{}";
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
      /\{(\d*)([td]?)\}/g,
      (_whole, place: string, how: string) => {
        const value = values[place ? Number(place) - 1 : next++] ?? "";
        if (how === "t") return translate(value);
        return how === "d" ? translateDays(value) : value;
      }
    );
  };

  function lookUp(text: string): string {
    const exact = texts.get(text);
    if (exact !== undefined) return exact;
    for (const { matcher, english } of patternsFor(text)) {
      const found = matcher.exec(text);
      if (found) return fill(english, found.slice(1));
    }
    return translateDays(text);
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

  return Object.assign(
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
}
