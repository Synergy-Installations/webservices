/**
 * Money: always whole cents, so that sums are exact to the cent. Pure, for
 * the server, forms and PDFs. Claude never calculates; this file does.
 */

/** Largest amount that makes sense here: 100 million Euro. */
const MAX_CENTS = 10_000_000_000;

/** A whole number of cents within the limits. */
export const isCents = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  Math.abs(value) <= MAX_CENTS;

/** Throws for anything that is no amount: a wrong sum must not go out. */
function assertCents(value: number): number {
  if (!isCents(value)) throw new RangeError(`No amount in cents: ${value}`);
  return value;
}

/**
 * Rounds to whole cents, halves away from zero („kaufmännisch“). Removes the
 * dust of binary fractions first: 1.005 € × 100 is 100.49999999999999.
 */
export function roundCents(cents: number): number {
  const sign = cents < 0 ? -1 : 1;
  const rounded = sign * Math.round(Number(Math.abs(cents).toPrecision(14)));
  // Not -0.
  return assertCents(rounded === 0 ? 0 : rounded);
}

/** Price × quantity, e.g. 12,5 m at 3,20 €. */
export const timesCents = (cents: number, quantity: number): number =>
  roundCents(assertCents(cents) * quantity);

/** `percent` of an amount, e.g. the tax. */
export const percentOf = (cents: number, percent: number): number =>
  roundCents((assertCents(cents) * percent) / 100);

/** Purchase price plus Aufschlag: 100 € and 12 % are 112 €. */
export const addMarkup = (cents: number, percent: number): number =>
  roundCents((assertCents(cents) * (100 + percent)) / 100);

export const sumCents = (amounts: readonly number[]): number =>
  assertCents(amounts.reduce((sum, cents) => sum + assertCents(cents), 0));

/** „1.234,50 €“. The same on every server, whatever language it has. */
export function formatCents(cents: number): string {
  const absolute = Math.abs(assertCents(cents));
  const euros = String(Math.floor(absolute / 100)).replace(
    /\B(?=(\d{3})+$)/g,
    "."
  );
  const rest = String(absolute % 100).padStart(2, "0");
  return `${cents < 0 ? "-" : ""}${euros},${rest} €`;
}

/** An amount as it stands in an input: „1234,50“. */
export const centsToInput = (cents: number): string =>
  formatCents(cents).replace(/[.\s€]/g, "");

/**
 * Reads an amount someone typed: „1.234,50 €“, „1234,5“, „1234.50“, „1.234“
 * (a dot with three digits after it separates thousands). Null if it is no
 * amount or has more than two digits after the comma.
 */
export function parseEuro(text: unknown): number | null {
  if (typeof text !== "string") return null;
  const compact = text.replace(/[\s€]/g, "");
  const match =
    /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(compact) ??
    /^(-?)(\d+)\.(\d{1,2})$/.exec(compact);
  if (!match) return null;
  const [, sign, euros, rest = ""] = match;
  const cents =
    Number(euros.replace(/\./g, "")) * 100 + Number(rest.padEnd(2, "0"));
  if (!isCents(cents)) return null;
  return sign && cents ? -cents : cents;
}

/* ------------------------------------------------------------------ */
/* Tax                                                                  */
/* ------------------------------------------------------------------ */

/** The only rates offers and invoices use. */
export const TAX_RATES = [20, 0] as const;
export type TaxRate = (typeof TAX_RATES)[number];

/** Why there is no tax: has to stand on the offer and the invoice. */
export const TAX_REASONS = {
  reverseCharge:
    "Übergang der Steuerschuld auf den Leistungsempfänger (Reverse Charge)",
  constructionWork:
    "Bauleistung: Übergang der Steuerschuld gemäß § 19 Abs. 1a UStG",
} as const;

const MAX_REASON_LENGTH = 200;

export type Tax = { rate: 20 } | { rate: 0; reason: string };

/** 20 %, or 0 % with a reason; a German sentence if something is missing. */
export function parseTax(value: unknown): { tax: Tax } | { error: string } {
  const input = (value && typeof value === "object" ? value : {}) as {
    rate?: unknown;
    reason?: unknown;
  };
  if (input.rate === 20) return { tax: { rate: 20 } };
  if (input.rate !== 0) {
    return { error: "Bitte 20 % oder 0 % Umsatzsteuer wählen." };
  }
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (!reason) {
    return { error: "Bei 0 % Umsatzsteuer bitte den Grund dazuschreiben." };
  }
  if (reason.length > MAX_REASON_LENGTH) {
    return {
      error: `Der Grund darf höchstens ${MAX_REASON_LENGTH} Zeichen haben.`,
    };
  }
  return { tax: { rate: 0, reason } };
}

export interface Totals {
  netCents: number;
  taxCents: number;
  grossCents: number;
}

/**
 * Sum of all lines and the tax on it. The tax is taken once from the sum,
 * not line by line, so that it matches what a calculator says.
 */
export function totalsOf(lineCents: readonly number[], tax: Tax): Totals {
  const netCents = sumCents(lineCents);
  const taxCents = percentOf(netCents, tax.rate);
  return { netCents, taxCents, grossCents: netCents + taxCents };
}
