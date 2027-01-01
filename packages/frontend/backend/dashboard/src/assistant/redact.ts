/**
 * Takes phone numbers, e-mail addresses, bank accounts and UID numbers out of
 * a text before it goes to Claude. Names and addresses stay. Pure, server only.
 *
 * Rather one number too many than one too few; dates, amounts and ids stay.
 * Built with `new RegExp` where the language level of the app does not know
 * the syntax.
 */

const EMAIL = /[^\s@<>()[\]{},;:"'|\\]+@[^\s@<>()[\]{},;:"'|\\]+\.[a-z]{2,}/gi;

/** Two letters, two digits, then blocks: what an IBAN looks like. */
const IBAN = new RegExp(
  "(?<!\\w)[A-Z]{2}\\d{2}(?:[ \\u00a0-]?[A-Z0-9]{2,4}){3,8}(?!\\w)",
  "gi"
);
/** Typed with a mistake, an Austrian or German one is still one. */
const IBAN_LENGTHS: Record<string, number> = { AT: 20, DE: 22, CH: 21, LI: 21 };

/** The check digits of an IBAN (ISO 7064, mod 97). */
function isIban(text: string): boolean {
  const iban = text.replace(/[^a-z0-9]/gi, "").toUpperCase();
  if (iban.length < 15 || iban.length > 34) return false;
  if (IBAN_LENGTHS[iban.slice(0, 2)] === iban.length) return true;
  let rest = 0;
  for (const char of (iban.slice(4) + iban.slice(0, 4)).split("")) {
    const value = parseInt(char, 36);
    rest = (rest * (value > 9 ? 100 : 10) + value) % 97;
  }
  return rest === 1;
}

const UID = new RegExp(
  "(?<!\\w)(?:" +
    [
      "ATU[ .-]?\\d{8}",
      "DE ?\\d{9}",
      "CHE[ -]?\\d{3}\\.?\\d{3}\\.?\\d{3}",
      "(?:IT|HR) ?\\d{11}",
      "(?:SI|HU|LU) ?\\d{8}",
      "(?:SK|PL) ?\\d{10}",
      "CZ ?\\d{8,10}",
      "NL ?\\d{9}B\\d{2}",
      "FR ?[A-Z0-9]{2} ?\\d{9}",
      "BE ?[01]\\d{9}",
    ].join("|") +
    ")(?!\\w)",
  "gi"
);

/** Between the digits of a phone number: „0664 / 123 45-67“. */
const GAP = "[ \\u00a0\\/().-]{0,3}";
/** With country code or a leading zero. Not inside words, file names or ids. */
const PHONE = new RegExp(
  `(?<!\\w)(?<!\\w-)(?:(?:\\+|00)[1-9]|0[1-9])(?:${GAP}\\d){5,13}(?!\\w)(?!-[0-9a-f]{4})`,
  "gi"
);
/** Without a zero, but named: „Tel. 664 123 45 67“. */
const NAMED_PHONE = new RegExp(
  `(?<![a-zäöü])((?:tel(?:efon)?|handy|mobil|mobile|phone|fax)(?:nummer|nr|number)?[\\s.:="']{0,6})(\\(?\\d(?:${GAP}\\d){4,13})(?!\\w)`,
  "gi"
);

/**
 * Dates look like phone numbers with dots. One with four digits for the year
 * always counts as a date, a short one only if no number stands before it.
 */
const DATE = new RegExp(
  "((?<!\\d)(?:0?[1-9]|[12]\\d|3[01])\\. ?(?:0?[1-9]|1[0-2])\\. ?(?:19|20)\\d{2}(?!\\d)" +
    "|(?<!\\d)(?<!\\d[ .\\/-])(?:0?[1-9]|[12]\\d|3[01])\\.(?:0?[1-9]|1[0-2])\\.\\d{2}(?!\\d)(?![ .\\/-]\\d)" +
    "|(?<!\\d)(?:19|20)\\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])(?!\\d))"
);

const replacePhones = (
  text: string,
  replace: (phone: string) => string
): string =>
  text
    .split(DATE)
    // The split keeps the dates at the odd places.
    .map((part, index) =>
      index % 2
        ? part
        : part
            .replace(PHONE, replace)
            .replace(
              NAMED_PHONE,
              (_, name: string, phone: string) => name + replace(phone)
            )
    )
    .join("");

/** The text with „[E-Mail]“, „[IBAN]“, „[UID]“ and „[Telefon]“ in place. */
export const withoutContactData = (text: string): string =>
  replacePhones(
    text
      .replace(EMAIL, "[E-Mail]")
      .replace(IBAN, (found) => (isIban(found) ? "[IBAN]" : found))
      .replace(UID, "[UID]"),
    () => "[Telefon]"
  );

/**
 * What was taken out, each once and in the order of the text: for fields our
 * code fills in, since Claude does not know them.
 */
export function contactDataOf(text: string): {
  emails: string[];
  phones: string[];
} {
  const emails: string[] = [];
  const phones: string[] = [];
  const note = (list: string[]) => (found: string) => {
    const value = found.trim();
    if (!list.includes(value)) list.push(value);
    return " ";
  };
  replacePhones(
    text
      .replace(EMAIL, note(emails))
      .replace(IBAN, (found) => (isIban(found) ? " " : found))
      .replace(UID, " "),
    note(phones)
  );
  return { emails, phones };
}

/**
 * The same with a number for each: „[Telefon 2]“. So Claude can say where
 * one belongs without knowing it, and `back` puts it in again.
 */
export function withContactMarks(text: string): {
  text: string;
  back: (answer: string) => string;
} {
  const values = new Map<string, string>();
  const mark = (name: string) => {
    let count = 0;
    return (found: string) => {
      const key = `[${name} ${++count}]`;
      values.set(key, found.trim());
      return key;
    };
  };
  const phone = mark("Telefon");
  const marked = replacePhones(
    text
      .replace(EMAIL, mark("E-Mail"))
      .replace(IBAN, (found) => (isIban(found) ? "[IBAN]" : found))
      .replace(UID, "[UID]"),
    phone
  );
  return {
    text: marked,
    back: (answer) =>
      answer.replace(
        /\[(?:E-Mail|Telefon) \d+\]/g,
        (key) => values.get(key) ?? ""
      ),
  };
}
