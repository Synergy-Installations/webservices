/** Finding an Anfrage by what people call it — pure. */

/** „Müller, Hauptstraße“ → "muller hauptstrasse" */
export const plainText = (text: string): string =>
  text
    .toLowerCase()
    .replace(/ß/g, "ss")
    // How umlauts are typed without them.
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Say nothing about which Anfrage is meant. */
const FILLERS = new Set(
  "der die das den dem des vom von bei beim in im am an auf fuer und mit zum zur herr herrn frau familie fam projekt anfrage kunde kundin".split(
    " "
  )
);

export interface SearchEntry {
  /** What it is called; counts most. */
  name: string;
  /** Everything else that can be searched. */
  text: string;
}

/**
 * The entries with all words, in the order they came in; the name counts
 * more. If none has them all, those with most of them, so that a slip of the
 * pen still finds something (`isExact` is false then).
 */
export function search<T extends SearchEntry>(
  entries: readonly T[],
  query: string
): { found: T[]; isExact: boolean } {
  const all = plainText(query).split(" ").filter(Boolean);
  const meaningful = all.filter((word) => !FILLERS.has(word));
  const words = meaningful.length ? meaningful : all;
  if (!words.length) return { found: [...entries], isExact: true };

  const rated = entries.map((entry) => {
    const name = ` ${plainText(entry.name)}`;
    const text = ` ${plainText(entry.text)}`;
    let hits = 0;
    let score = 0;
    for (const word of words) {
      const inName = name.includes(word);
      if (!inName && !text.includes(word)) continue;
      hits += 1;
      score += inName ? (name.includes(` ${word}`) ? 4 : 2) : 1;
    }
    return { entry, hits, score };
  });
  const most = Math.max(0, ...rated.map(({ hits }) => hits));
  return {
    found: rated
      .filter(({ hits }) => hits > 0 && hits === most)
      .sort((a, b) => b.score - a.score)
      .map(({ entry }) => entry),
    isExact: most === words.length,
  };
}
