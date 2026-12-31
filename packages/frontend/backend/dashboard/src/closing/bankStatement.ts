/**
 * A bank statement as a list (CSV or Excel): which line could pay which
 * invoice — pure. Every bank writes its columns differently, so they are
 * guessed and can be corrected. It only suggests: nothing is entered until a
 * person confirms it, and lines nobody confirms are not stored anywhere.
 */
import {
  PRICE_SOURCES,
  type PriceSourceKey,
  type PriceTable,
} from "../material/priceSource";
import { isDayKey, isObject, readText } from "../platform/inputs";
import { isCents } from "../platform/money";
import { foldText } from "../platform/searchText";

export const BANK_COLUMNS = {
  day: "Tag der Buchung",
  amount: "Betrag",
  purpose: "Verwendungszweck",
  payer: "Wer bezahlt hat",
  reference: "Zahlungsreferenz",
} as const;
export type BankColumn = keyof typeof BANK_COLUMNS;
export type BankMapping = Partial<Record<BankColumn, string>>;

const WORDS: [BankColumn, RegExp][] = [
  ["day", /buchungsdatum|buchungstag|^datum|^valuta|^date/],
  ["amount", /betrag|umsatz(?!text)|amount/],
  ["reference", /referenz|reference/],
  ["purpose", /zweck|buchungs-?(text|details)|umsatztext|^text|purpose/],
  [
    "payer",
    /^(?!.*(iban|bic|konto)).*(partner|auftraggeber|zahler|zahlungspflicht|^name)/,
  ],
];

/** "2027-02-03" out of „03.02.2027“, „3.2.27“, „03/02/2027“ or itself. */
export function readBankDay(text: string): string | null {
  const [value] = text.trim().split(/[ T]/);
  const iso = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/.exec(value);
  const local = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4}|\d{2})$/.exec(value);
  const parts = iso
    ? [iso[1], iso[2], iso[3]]
    : local && [local[3], local[2], local[1]];
  if (!parts) return null;
  const [year, month, day] = parts;
  const key = `${year.length === 2 ? `20${year}` : year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  return isDayKey(key) ? key : null;
}

/** „1.234,56 EUR“, „+12.30“, „1,234.56“, „12,30-“; null: no amount. */
export function readBankAmount(text: string): number | null {
  const compact = text.replace(/\u2212/g, "-").replace(/EUR|€|[\s'’]/gi, "");
  const match = /^([+-]?)(\d[\d.,]*)([+-]?)$/.exec(compact);
  if (!match || (match[1] && match[3])) return null;
  const amount =
    /^(\d+|\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(match[2]) ??
    /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(match[2]);
  if (!amount) return null;
  const [, euros, rest = ""] = amount;
  const cents =
    Number(euros.replace(/[.,]/g, "")) * 100 + Number(rest.padEnd(2, "0"));
  if (!isCents(cents)) return null;
  return cents && (match[1] || match[3]) === "-" ? -cents : cents;
}

/** Without a head, the cells themselves say what they are. */
function guessByContent({ columns, rows }: PriceTable): BankMapping {
  const sample = rows.slice(0, 30);
  const share = (index: number, fits: (cell: string) => boolean) =>
    sample.filter(({ cells }) => fits(cells[index] ?? "")).length /
    sample.length;
  const find = (fits: (cell: string) => boolean, taken: number[] = []) =>
    columns.findIndex(
      (_, index) => !taken.includes(index) && share(index, fits) > 0.8
    );
  const day = find((cell) => !!readBankDay(cell));
  const amount = find(
    (cell) => /[.,]\d{2}\D*$/.test(cell) && readBankAmount(cell) !== null,
    [day]
  );
  const length = (index: number) =>
    sample.reduce((sum, { cells }) => sum + (cells[index] ?? "").length, 0);
  const texts = columns
    .map((_, index) => index)
    .filter(
      (index) =>
        index !== day &&
        index !== amount &&
        share(index, (cell) => !!readBankDay(cell)) < 0.5
    )
    .sort((a, b) => length(b) - length(a));
  return {
    ...(day >= 0 ? { day: columns[day] } : {}),
    ...(amount >= 0 ? { amount: columns[amount] } : {}),
    ...(texts.length && length(texts[0]) ? { purpose: columns[texts[0]] } : {}),
  };
}

/** A first guess: by the names of the columns, else by what stands in them. */
export function suggestBankMapping(table: PriceTable): BankMapping {
  const mapping: BankMapping = {};
  const taken = new Set<string>();
  for (const [field, word] of WORDS) {
    const free = table.columns.filter((name) => !taken.has(name));
    const column = free.find((name) => word.test(foldText(name)));
    if (!column) continue;
    mapping[field] = column;
    taken.add(column);
  }
  return mapping.day && mapping.amount ? mapping : guessByContent(table);
}

export interface BankRow {
  /** Line in the file, from 1. */
  row: number;
  day: string;
  cents: number;
  purpose: string;
  payer: string;
  /**
   * The same for the same booking in another file: day, amount and texts,
   * and which of several equal ones it is.
   */
  key: string;
}

export interface BankInput {
  rows: BankRow[];
  /** Money that went out, and lines that are no booking. */
  skipped: number;
}

/** The request of the page, or a sentence. */
export function parseBankStatement(
  body: unknown
): { value: BankInput } | { error: string } {
  const input = isObject(body) ? body : {};
  const kind = readText(input.kind) as PriceSourceKey;
  if (!Object.prototype.hasOwnProperty.call(PRICE_SOURCES, kind)) {
    return { error: "Bitte den Kontoauszug als Datei wählen." };
  }
  const read = PRICE_SOURCES[kind].read(
    typeof input.content === "string" ? input.content : ""
  );
  if ("error" in read) return read;
  const { table } = read;
  const sent = isObject(input.mapping) ? input.mapping : {};
  const at: Partial<Record<BankColumn, number>> = {};
  for (const field of Object.keys(BANK_COLUMNS) as BankColumn[]) {
    const column = readText(sent[field]);
    if (!column) continue;
    const index = table.columns.indexOf(column);
    if (index < 0) return { error: "Bitte die Spalten noch einmal wählen." };
    at[field] = index;
  }
  if (at.day === undefined || at.amount === undefined) {
    return { error: "Bitte wählen, wo Tag und Betrag stehen." };
  }
  const rows: BankRow[] = [];
  const seen = new Map<string, number>();
  for (const { number, cells } of table.rows) {
    const cell = (field: BankColumn) =>
      at[field] === undefined
        ? ""
        : (cells[at[field]!] ?? "").replace(/\s+/g, " ").trim();
    const day = readBankDay(cell("day"));
    const cents = readBankAmount(cell("amount"));
    if (!day || !cents || cents < 0) continue;
    const payer = cell("payer");
    const purpose = [cell("purpose"), cell("reference")]
      .filter(Boolean)
      .join(" · ");
    const same = [day, cents, plain(purpose), plain(payer)].join("|");
    const count = (seen.get(same) ?? 0) + 1;
    seen.set(same, count);
    rows.push({
      row: number,
      day,
      cents,
      purpose: purpose.slice(0, 300),
      payer: payer.slice(0, 120),
      key: `${same}|${count}`,
    });
  }
  if (!rows.length) {
    return {
      error:
        "In diesen Spalten steht kein Geldeingang. Bitte Tag und Betrag prüfen.",
    };
  }
  return { value: { rows, skipped: table.rows.length - rows.length } };
}

/** Letters and digits only: „RE 2027/0012“ is „re20270012“. */
const plain = (text: string): string =>
  foldText(text).replace(/[^a-z0-9]/g, "");

/* ------------------------------------------------------------------ */
/* Which invoice?                                                       */
/* ------------------------------------------------------------------ */

export interface OpenInvoice {
  invoiceId: string;
  submitId: string;
  number: string;
  customer: string;
  openCents: number;
}

export const MATCHES = {
  sure: "Nummer und Betrag stimmen",
  number: "Nummer stimmt, Betrag weicht ab",
  name: "Betrag und Name stimmen",
  amount: "Nur der Betrag stimmt",
} as const;
export type MatchKind = keyof typeof MATCHES;

export interface BankSuggestion extends Omit<BankRow, "key"> {
  /** It was entered from an earlier file. */
  isKnown: boolean;
  match: { invoiceId: string; kind: MatchKind } | null;
}

/** With spaces and signs in between, but not inside a longer number. */
const stands = (text: string, part: string): boolean =>
  !!part &&
  new RegExp(
    `${/^\d/.test(part) ? "(?<!\\d)" : ""}${part.split("").join("[^a-z0-9]*")}(?!\\d)`
  ).test(text);

/** The number, or its digits if somebody left the letters before it out. */
export function namesInvoice(text: string, number: string): boolean {
  const all = foldText(text);
  const whole = plain(number);
  const digits = whole.replace(/^[a-z]+/, "");
  return stands(all, whole) || (digits.length >= 6 && stands(all, digits));
}

const NO_NAMES = new Set([
  ..."familie frau herr und gmbh ges kg og ag eu mbh co dipl ing dr mag".split(
    " "
  ),
]);
const namesOf = (text: string): string[] =>
  foldText(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !NO_NAMES.has(word));

/** Half of the words of the customer at least, and one of them. */
const isSameName = (payer: string, customer: string): boolean => {
  const words = namesOf(customer);
  const found = new Set(namesOf(payer));
  const hits = words.filter((word) => found.has(word)).length;
  return hits > 0 && hits * 2 >= words.length;
};

/**
 * One invoice for each line, the safest reason first. An invoice that is
 * covered by one line is no longer suggested for the next.
 */
export function suggestInvoices(
  rows: readonly BankRow[],
  invoices: readonly OpenInvoice[],
  known: ReadonlySet<string> = new Set()
): BankSuggestion[] {
  const open = new Map(
    invoices.map((invoice) => [invoice.invoiceId, invoice.openCents])
  );
  const found = new Map<string, BankSuggestion["match"]>();
  const fresh = rows.filter(({ key }) => !known.has(key));
  const isOpen = ({ invoiceId }: OpenInvoice) => open.get(invoiceId)! > 0;
  const take = (
    row: BankRow,
    kind: MatchKind,
    candidates: readonly OpenInvoice[]
  ) => {
    // Two that fit equally well: a person has to choose.
    if (candidates.length !== 1) return;
    const [{ invoiceId }] = candidates;
    found.set(row.key, { invoiceId, kind });
    open.set(invoiceId, open.get(invoiceId)! - row.cents);
  };
  const round = (
    kind: MatchKind,
    fits: (row: BankRow, invoice: OpenInvoice) => boolean
  ) => {
    for (const row of fresh) {
      if (found.has(row.key)) continue;
      take(
        row,
        kind,
        invoices.filter((invoice) => isOpen(invoice) && fits(row, invoice))
      );
    }
  };
  const isAmount = (row: BankRow, { invoiceId }: OpenInvoice) =>
    row.cents === open.get(invoiceId);
  const isNumber = (row: BankRow, { number }: OpenInvoice) =>
    namesInvoice(row.purpose, number);

  round(
    "sure",
    (row, invoice) => isNumber(row, invoice) && isAmount(row, invoice)
  );
  round("number", isNumber);
  round(
    "name",
    (row, invoice) =>
      isAmount(row, invoice) &&
      isSameName(`${row.payer} ${row.purpose}`, invoice.customer)
  );
  round("amount", isAmount);

  return rows.map(({ key, ...row }) => ({
    ...row,
    isKnown: known.has(key),
    match: found.get(key) ?? null,
  }));
}

/** What the person chose: line → invoice. */
export function parseChoices(
  value: unknown
): Map<number, string> | { error: string } {
  if (!Array.isArray(value) || !value.length) {
    return { error: "Bitte mindestens eine Zahlung ankreuzen." };
  }
  const choices = new Map<number, string>();
  for (const entry of value) {
    if (
      !isObject(entry) ||
      !Number.isInteger(entry.row) ||
      typeof entry.invoiceId !== "string" ||
      choices.has(entry.row as number)
    ) {
      return { error: "Die Auswahl war unvollständig. Bitte neu laden." };
    }
    choices.set(entry.row as number, entry.invoiceId);
  }
  return choices;
}
