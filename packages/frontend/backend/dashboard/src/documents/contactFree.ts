/**
 * Text without the contact data of the customer, for Claude — pure. Answers
 * and notes are free text, so names and numbers can stand anywhere in them.
 */

const EMAIL = /[^\s<>()[\],;:"]+@[^\s<>()[\],;:"]+\.[a-z]{2,}/gi;
/** Starts with + or 0 and has at least seven more digits. */
const PHONE = /(?:\+|\b0)\d(?:[\s/()-]*\d){6,}/g;
const LETTER = "a-zA-ZäöüÄÖÜßàâçéèêëîïôùûœ";

const escaped = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replaces a word or name wherever it stands on its own. */
const without = (text: string, word: string, instead: string): string =>
  text.replace(
    new RegExp(`(^|[^${LETTER}])${escaped(word)}(?![${LETTER}])`, "gi"),
    (_match, before: string) => `${before}${instead}`
  );

export function contactFree(
  text: string,
  contact: { customerName: string; address: string }
): string {
  let result = text.replace(EMAIL, "[E-Mail]").replace(PHONE, "[Telefon]");
  const parts = (value: string, minLength: number) =>
    value
      .split(/[\n,;]/)
      .flatMap((part) => [part, ...part.split(/\s+/)])
      .map((part) => part.trim())
      .filter((part) => part.length >= minLength && /[a-zäöüß]/i.test(part))
      // The longest first, so that „Maria Muster“ goes as a whole.
      .sort((a, b) => b.length - a.length);
  for (const part of parts(contact.address, 4)) {
    result = without(result, part, "[Adresse]");
  }
  for (const part of parts(contact.customerName, 3)) {
    result = without(result, part, "[Kunde]");
  }
  return result;
}
