/**
 * What of an invoice is paid, and which letter comes next — pure. An invoice
 * itself never changes after its release (invoice.ts): payments and letters
 * stand beside it. Read and written in paymentStore.ts.
 */
import {
  isDayKey,
  isObject,
  readText,
  todayInVienna,
} from "../platform/inputs";
import { formatCents, parseEuro, sumCents } from "../platform/money";
import {
  dueDay,
  type Invoice,
  invoiceTotals,
  isIssued,
  isValidInvoice,
} from "./invoice";

export interface Payment {
  _id: string;
  submitId: string;
  invoiceId: string;
  /** Below zero: money that went back. */
  cents: number;
  /** When it arrived, "YYYY-MM-DD". */
  day: string;
  source: PaymentSource;
  note: string;
  /** Who entered or confirmed it. */
  by: string;
}

export const PAYMENT_SOURCES = {
  hand: "Von Hand eingetragen",
  bank: "Aus dem Kontoauszug",
  import: "Aus dem Import",
} as const;
export type PaymentSource = keyof typeof PAYMENT_SOURCES;

/** What goes to the customer about an invoice, in this order. */
export const LETTERS = {
  invoice: "Rechnung",
  reminder: "Zahlungserinnerung",
  first: "1. Mahnung",
  second: "2. Mahnung",
} as const;
export type LetterKind = keyof typeof LETTERS;
export type DunningKind = Exclude<LetterKind, "invoice">;

export const DUNNING_KINDS = ["reminder", "first", "second"] as const;
export const isDunningKind = (value: unknown): value is DunningKind =>
  DUNNING_KINDS.includes(value as DunningKind);

export interface InvoiceLetter {
  _id: string;
  invoiceId: string;
  kind: LetterKind;
  /** Null: sent by post or otherwise, only noted here. */
  to: string | null;
  /** ISO date. */
  at: string;
  by: string;
  /** Asked for with it on top of the invoice. */
  chargeCents: number;
  /** The new last day to pay; null for the invoice itself. */
  termDay: string | null;
}

export interface Balance {
  /** Of the invoice; 0 once it is cancelled. */
  owedCents: number;
  /** Spesen of the Mahnungen. */
  chargeCents: number;
  paidCents: number;
  /** Still to pay, with the Spesen; never below zero. */
  openCents: number;
  /** Paid too much. */
  creditCents: number;
  dueDay: string | null;
  state: PaymentState;
}

export const PAYMENT_STATES = {
  overdue: "Überfällig",
  partly: "Teilweise bezahlt",
  open: "Offen",
  credit: "Zu viel bezahlt",
  paid: "Bezahlt",
} as const;
export type PaymentState = keyof typeof PAYMENT_STATES;

/**
 * The Spesen are asked for, but they do not hold up anything: an invoice
 * counts as paid as soon as its own amount is there.
 */
export function balanceOf(
  invoice: Invoice,
  payments: readonly Pick<Payment, "cents">[],
  letters: readonly Pick<InvoiceLetter, "chargeCents">[],
  today: string = todayInVienna()
): Balance {
  const isValid = isValidInvoice(invoice);
  const owedCents = isValid
    ? Math.max(0, invoiceTotals(invoice.content).due.grossCents)
    : 0;
  const chargeCents = isValid
    ? sumCents(letters.map((letter) => letter.chargeCents))
    : 0;
  const paidCents = sumCents(payments.map(({ cents }) => cents));
  const isPaid = paidCents >= owedCents;
  const due =
    isValid && invoice.issuedOn
      ? dueDay(invoice.issuedOn, invoice.content.paymentDays)
      : null;
  const creditCents = Math.max(0, paidCents - owedCents - chargeCents);
  return {
    owedCents,
    chargeCents,
    paidCents,
    openCents: isPaid ? 0 : owedCents + chargeCents - paidCents,
    creditCents,
    dueDay: due,
    state: creditCents
      ? "credit"
      : isPaid
        ? "paid"
        : due && due < today
          ? "overdue"
          : paidCents > 0
            ? "partly"
            : "open",
  };
}

/** Day of the payment that made it complete; null: something is missing. */
export function paidOn(
  owedCents: number,
  payments: readonly Pick<Payment, "cents" | "day">[]
): string | null {
  if (!payments.length) return null;
  if (sumCents(payments.map(({ cents }) => cents)) < owedCents) return null;
  return payments.map(({ day }) => day).reduce((a, b) => (a > b ? a : b));
}

/* ------------------------------------------------------------------ */
/* Letters                                                              */
/* ------------------------------------------------------------------ */

/** „Zahlungen“ in the settings (platform/features/daily.ts). */
export interface DunningRules {
  /** After the last day to pay. */
  reminderDays: number;
  /** After the reminder. */
  firstDays: number;
  /** After the first Mahnung. */
  secondDays: number;
  /** The customer gets so many days more. */
  termDays: number;
  charges: boolean;
  /** Euro for each Mahnung. */
  chargeAmount: number;
}

export interface NextLetter {
  kind: DunningKind;
  /** From this day on it is suggested. */
  from: string;
  isDue: boolean;
  chargeCents: number;
  /** Suggested new last day to pay. */
  termDay: string;
}

/** Null: nothing is open, or the last Mahnung is already out. */
export function nextLetter(
  balance: Balance,
  letters: readonly Pick<InvoiceLetter, "kind" | "at" | "termDay">[],
  rules: DunningRules,
  today: string = todayInVienna()
): NextLetter | null {
  if (!balance.openCents || !balance.dueDay) return null;
  const sent = new Map(letters.map((letter) => [letter.kind, letter]));
  const kind = DUNNING_KINDS.find((key) => !sent.has(key));
  if (!kind) return null;
  const wait = {
    reminder: rules.reminderDays,
    first: rules.firstDays,
    second: rules.secondDays,
  }[kind];
  const before = sent.get(kind === "second" ? "first" : "reminder");
  const after = dueDay(
    before ? todayInVienna(new Date(before.at)) : balance.dueDay,
    // One day after the last one to pay at the earliest.
    before ? wait : Math.max(1, wait)
  );
  // Never before the term of the letter before is over.
  const from =
    before?.termDay && before.termDay >= after
      ? dueDay(before.termDay, 1)
      : after;
  return {
    kind,
    from,
    isDue: from <= today,
    chargeCents:
      rules.charges && kind !== "reminder"
        ? Math.round(rules.chargeAmount * 100)
        : 0,
    termDay: dueDay(today, rules.termDays),
  };
}

/** Everything about the money of one invoice, for its page. */
export interface InvoiceAccount {
  balance: Balance;
  /** The newest first. */
  payments: Payment[];
  letters: InvoiceLetter[];
  next: NextLetter | null;
}

/** How many of the kind went out, as the page saw it. */
export const countOf = (
  { letters }: Pick<InvoiceAccount, "letters">,
  kind: LetterKind
): number => letters.filter((letter) => letter.kind === kind).length;

/* ------------------------------------------------------------------ */
/* What the page sends                                                  */
/* ------------------------------------------------------------------ */

export const PAYMENT_LIMITS = { note: 300 } as const;

export type PaymentInput = Pick<Payment, "cents" | "day" | "note">;
export type PaymentErrors = Partial<Record<keyof PaymentInput, string>>;

/** `cents` comes as it was typed: „1.234,50“. */
export function parsePayment(
  value: unknown,
  today: string = todayInVienna()
): { value: PaymentInput } | { errors: PaymentErrors } {
  const input = isObject(value) ? value : {};
  const errors: PaymentErrors = {};
  const cents = parseEuro(input.cents);
  if (!cents) errors.cents = "Bitte einen Betrag eintragen, z. B. 1.234,50.";
  const { day } = input;
  if (!isDayKey(day)) errors.day = "Bitte den Tag wählen.";
  else if (day > today) errors.day = "Der Tag liegt in der Zukunft.";
  const note = readText(input.note);
  if (note.length > PAYMENT_LIMITS.note) {
    errors.note = `Bitte höchstens ${PAYMENT_LIMITS.note} Zeichen.`;
  }
  return Object.keys(errors).length
    ? { errors }
    : { value: { cents: cents!, day: day as string, note } };
}

/** A letter needs an address, or it was sent without the dashboard. */
export function parseTermDay(
  value: unknown,
  today: string = todayInVienna()
): { value: string } | { error: string } {
  if (!isDayKey(value)) return { error: "Bitte die neue Frist wählen." };
  if (value <= today) return { error: "Die neue Frist muss später sein." };
  return { value };
}

/* ------------------------------------------------------------------ */
/* All of them together                                                 */
/* ------------------------------------------------------------------ */

/** One invoice on the page „Zahlungen“. */
export interface PaymentRow {
  submitId: string;
  invoiceId: string;
  number: string;
  /** Of the Anfrage. */
  project: string;
  customer: string;
  issuedOn: string;
  balance: Balance;
  next: NextLetter | null;
  /** The last letter that went out. */
  lastLetter: Pick<InvoiceLetter, "kind" | "at"> | null;
}

export const PAYMENT_VIEWS = {
  overdue: "Überfällig",
  open: "Offen",
  paid: "Bezahlt",
} as const;
export type PaymentView = keyof typeof PAYMENT_VIEWS;

const IN_VIEW: Record<PaymentView, readonly PaymentState[]> = {
  overdue: ["overdue"],
  open: ["overdue", "partly", "open"],
  paid: ["paid", "credit"],
};

/** What is open the longest first; paid ones the newest first. */
export function rowsIn(
  view: PaymentView,
  rows: readonly PaymentRow[]
): PaymentRow[] {
  const found = rows.filter(({ balance }) =>
    IN_VIEW[view].includes(balance.state)
  );
  return view === "paid"
    ? found.sort(
        (a, b) =>
          Number(b.balance.state === "credit") -
            Number(a.balance.state === "credit") ||
          b.issuedOn.localeCompare(a.issuedOn)
      )
    : found.sort((a, b) =>
        (a.balance.dueDay ?? "").localeCompare(b.balance.dueDay ?? "")
      );
}

export const openSum = (rows: readonly PaymentRow[]): string =>
  formatCents(sumCents(rows.map(({ balance }) => balance.openCents)));

/** A draft or a Storno has no payments. */
export const hasPayments = (invoice: Invoice): boolean =>
  isIssued(invoice) && invoice.content.kind !== "cancellation";
