/**
 * Keys of pages, questions and options. A key is made once and never changes:
 * conditions, answers and Vorlagen know the question by it, whatever it is
 * called later. Also used as a key in the database, so without dots.
 */
export const isKey = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,39}$/.test(value);

const LETTERS = "abcdefghijkmnpqrstuvwxyz23456789";

/** „frage-k3p9x2“, not one of those that are taken. */
export function newKey(
  start: string,
  taken: ReadonlySet<string> = new Set()
): string {
  for (;;) {
    const random = new Uint8Array(6);
    crypto.getRandomValues(random);
    const key = `${start}-${Array.from(random, (byte) => LETTERS[byte % LETTERS.length]).join("")}`;
    if (!taken.has(key)) return key;
  }
}
