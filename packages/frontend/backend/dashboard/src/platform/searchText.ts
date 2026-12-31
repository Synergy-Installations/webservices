/**
 * Words to search by. Forgives umlauts („Mueller“ and „Müller“ are the same)
 * and one wrong, missing or swapped letter in a longer word. Pure.
 *
 * What is searched is stored folded (`wordsOf`), so an index finds the start
 * of a word without reading everything. For names also `typoKeys`: every
 * word with one letter left out. Two words that differ by one letter share
 * at least one of them.
 */

/** Longest word kept, and how long one has to be to forgive a letter. */
const MAX_WORD = 40;
const MIN_TYPO_WORD = 4;
const MAX_TYPO_WORD = 16;
/** More words than that say nothing new. */
export const MAX_SEARCH_WORDS = 8;

const UMLAUTS: Record<string, string> = { ä: "a", ö: "o", ü: "u", ß: "ss" };

/** Small letters without umlauts and accents; „ae“ counts like „ä“. */
export const foldText = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[äöüß]/g, (letter) => UMLAUTS[letter])
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ae/g, "a")
    .replace(/oe/g, "o")
    .replace(/ue/g, "u");

/** Each word once, folded, in the order of the text. */
export function wordsOf(
  texts: readonly (string | null | undefined)[],
  max = 200
): string[] {
  const words = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    for (const word of foldText(text).split(/[^a-z0-9]+/)) {
      if (!word) continue;
      words.add(word.slice(0, MAX_WORD));
      if (words.size >= max) return Array.from(words);
    }
  }
  return Array.from(words);
}

const mayHaveTypo = (word: string): boolean =>
  word.length >= MIN_TYPO_WORD &&
  word.length <= MAX_TYPO_WORD &&
  // A wrong digit is another number, not a typo.
  !/\d/.test(word);

/** The word and everything that is left of it without one letter. */
function variantsOf(word: string): string[] {
  const variants = new Set([word]);
  for (let index = 0; index < word.length; index++) {
    variants.add(word.slice(0, index) + word.slice(index + 1));
  }
  return Array.from(variants);
}

/** To be stored next to the words of names and titles. */
export const typoKeysOf = (words: readonly string[]): string[] =>
  Array.from(new Set(words.filter(mayHaveTypo).flatMap(variantsOf)));

/** The words somebody searches for; the last one may be unfinished. */
export const queryWords = (query: string): string[] =>
  wordsOf([query], MAX_SEARCH_WORDS);

/**
 * Filter for documents with `words` (and `typoKeys`): every word has to be
 * there. Null without anything to search for. `forgiving` also takes words
 * with one wrong letter.
 */
export function wordFilter(
  query: string,
  { forgiving = false }: { forgiving?: boolean } = {}
): { $and: Record<string, unknown>[] } | null {
  const words = queryWords(query);
  if (!words.length) return null;
  return {
    $and: words.map((word) => {
      // Only letters and digits are left, nothing to escape.
      const starts = { words: { $regex: `^${word}` } };
      return forgiving && mayHaveTypo(word)
        ? { $or: [starts, { typoKeys: { $in: variantsOf(word) } }] }
        : starts;
    }),
  };
}

/** Is it in these texts? For short lists that are there already. */
export function textMatches(
  query: string,
  texts: readonly (string | null | undefined)[]
): boolean {
  const words = wordsOf(texts);
  const typos = new Set(typoKeysOf(words));
  return queryWords(query).every(
    (wanted) =>
      words.some((word) => word.startsWith(wanted)) ||
      (mayHaveTypo(wanted) && variantsOf(wanted).some((key) => typos.has(key)))
  );
}
