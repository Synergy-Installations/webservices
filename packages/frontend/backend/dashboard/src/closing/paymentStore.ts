/**
 * Payments and letters of invoices. Server only. The content of an invoice
 * is never written here, only `paidAt`: when it was noted as paid.
 */
import { createHash } from "node:crypto";
import { Types } from "mongoose";
import { type AccessContext, canSeePrices } from "../auth/access";
import { SUBMIT_HEADING_FIELDS, submitHeading } from "../auth/invitations";
import InvoiceModel, { type InvoiceInterface } from "../db/models/invoice";
import InvoiceLetterModel, {
  type InvoiceLetterInterface,
} from "../db/models/invoiceLetter";
import PaymentModel, { type PaymentInterface } from "../db/models/payment";
import SubmitModel from "../db/models/submit";
import { dbConnect } from "../db/utils/mongodb";
import { featureConfig } from "../platform/featureStore";
import { todayInVienna } from "../platform/inputs";
import type { BankRow, OpenInvoice } from "./bankStatement";
import { ClosingError } from "./closingStore";
import { type Invoice, invoiceTotals } from "./invoice";
import { toInvoice } from "./invoiceStore";
import {
  balanceOf,
  type DunningRules,
  hasPayments,
  type InvoiceAccount,
  type InvoiceLetter,
  type LetterKind,
  nextLetter,
  paidOn,
  type Payment,
  type PaymentInput,
  type PaymentRow,
  type PaymentSource,
} from "./payments";

/** Who does it. */
export interface Clerk {
  userId: string;
  name: string;
}

const isTaken = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === 11000;

const toPayment = (doc: PaymentInterface): Payment => ({
  _id: String(doc._id),
  submitId: String(doc.submitId),
  invoiceId: String(doc.invoiceId),
  cents: doc.cents,
  day: doc.day,
  source: doc.source,
  note: doc.note ?? "",
  by: doc.byName ?? "",
});

const toLetter = (doc: InvoiceLetterInterface): InvoiceLetter => ({
  _id: String(doc._id),
  invoiceId: String(doc.invoiceId),
  kind: doc.kind,
  to: doc.to ?? null,
  at: new Date(doc.at).toISOString(),
  by: doc.byName ?? "",
  chargeCents: doc.chargeCents ?? 0,
  termDay: doc.termDay ?? null,
});

const byInvoice = <T extends { invoiceId: string }>(
  entries: readonly T[]
): Map<string, T[]> => {
  const found = new Map<string, T[]>();
  for (const entry of entries) {
    found.set(entry.invoiceId, [...(found.get(entry.invoiceId) ?? []), entry]);
  }
  return found;
};

export async function accountsOf(
  invoices: readonly Invoice[],
  today: string = todayInVienna()
): Promise<Map<string, InvoiceAccount>> {
  await dbConnect();
  const own = invoices.filter(hasPayments);
  const filter = {
    invoiceId: { $in: own.map(({ _id }) => new Types.ObjectId(_id)) },
  };
  const [payments, letters, rules] = await Promise.all([
    PaymentModel.find(filter)
      .sort({ day: -1, createdAt: -1 })
      .lean<PaymentInterface[]>(),
    InvoiceLetterModel.find(filter)
      .sort({ at: -1 })
      .lean<InvoiceLetterInterface[]>(),
    featureConfig("paymentTracking") as Promise<DunningRules>,
  ]);
  const paid = byInvoice(payments.map(toPayment));
  const sent = byInvoice(letters.map(toLetter));
  return new Map(
    own.map((invoice) => {
      const mine = {
        payments: paid.get(invoice._id) ?? [],
        letters: sent.get(invoice._id) ?? [],
      };
      const balance = balanceOf(invoice, mine.payments, mine.letters, today);
      return [
        invoice._id,
        {
          ...mine,
          balance,
          next: nextLetter(balance, mine.letters, rules, today),
        },
      ];
    })
  );
}

/** After every change of the payments. True: it is complete now. */
async function settle(invoice: Invoice): Promise<boolean> {
  const payments = await PaymentModel.find(
    { invoiceId: invoice._id },
    "cents day"
  ).lean<Pick<PaymentInterface, "cents" | "day">[]>();
  const { grossCents } = invoiceTotals(invoice.content).due;
  const isPaid = paidOn(grossCents, payments) !== null;
  const { modifiedCount } = await InvoiceModel.updateOne(
    { _id: invoice._id, paidAt: isPaid ? null : { $ne: null } },
    { $set: { paidAt: isPaid ? new Date() : null } },
    { timestamps: false }
  );
  return isPaid && modifiedCount > 0;
}

/** Long texts of a bank statement are not kept: only a print of them. */
const printOf = (key: string): string =>
  createHash("sha256").update(key).digest("hex");

/** Which lines of a statement are entered already. */
export async function knownLines(
  rows: readonly Pick<BankRow, "key">[]
): Promise<Set<string>> {
  await dbConnect();
  const prints = new Map(rows.map(({ key }) => [printOf(key), key]));
  const found = await PaymentModel.find(
    { bankKey: { $in: Array.from(prints.keys()) } },
    "bankKey"
  ).lean<{ bankKey: string }[]>();
  return new Set(found.map(({ bankKey }) => prints.get(bankKey)!));
}

/** Null: this line of the statement is entered already. */
export async function addPayment(
  invoice: Invoice,
  { cents, day, note }: PaymentInput,
  {
    by,
    source,
    bankKey = null,
  }: { by: Clerk; source: PaymentSource; bankKey?: string | null }
): Promise<{ payment: Payment; isPaidNow: boolean } | null> {
  await dbConnect();
  if (!hasPayments(invoice)) {
    throw new ClosingError(
      "Zahlungen gibt es nur bei freigegebenen Rechnungen."
    );
  }
  let doc: PaymentInterface;
  try {
    doc = (
      await PaymentModel.create({
        submitId: invoice.submitId,
        invoiceId: invoice._id,
        cents,
        day,
        note,
        source,
        bankKey: bankKey && printOf(bankKey),
        byUserId: by.userId,
        byName: by.name,
      })
    ).toObject();
  } catch (error) {
    if (bankKey && isTaken(error)) return null;
    throw error;
  }
  return { payment: toPayment(doc), isPaidNow: await settle(invoice) };
}

export async function removePayment(
  invoice: Invoice,
  paymentId: string
): Promise<Payment> {
  await dbConnect();
  const key = { _id: paymentId, invoiceId: invoice._id };
  const doc = await PaymentModel.findOne(key).lean<PaymentInterface>();
  if (!doc || !(await PaymentModel.deleteOne(key)).deletedCount) {
    throw new ClosingError("Diese Zahlung gibt es nicht mehr.", 404);
  }
  await settle(invoice);
  return toPayment(doc);
}

/* ------------------------------------------------------------------ */
/* Letters                                                              */
/* ------------------------------------------------------------------ */

/**
 * Notes the letter, then lets it go out; if that fails, the note goes again.
 * In this order two clicks at the same moment send it once.
 */
export async function sendLetter(
  invoice: Invoice,
  letter: {
    kind: LetterKind;
    to: string | null;
    chargeCents?: number;
    termDay?: string | null;
    /** How many of this kind the person saw on the page. */
    seen: number;
  },
  by: Clerk,
  send: () => Promise<void>
): Promise<InvoiceLetter> {
  await dbConnect();
  const { seen, chargeCents = 0, termDay = null, ...rest } = letter;
  const key = { invoiceId: invoice._id, kind: letter.kind };
  const already = () =>
    new ClosingError(
      "Das hat gerade schon jemand geschickt. Bitte die Seite neu laden."
    );
  if ((await InvoiceLetterModel.countDocuments(key)) !== seen) throw already();
  let doc: InvoiceLetterInterface;
  try {
    doc = (
      await InvoiceLetterModel.create({
        ...rest,
        chargeCents,
        termDay,
        submitId: invoice.submitId,
        invoiceId: invoice._id,
        number: seen + 1,
        at: new Date(),
        byUserId: by.userId,
        byName: by.name,
      })
    ).toObject();
  } catch (error) {
    if (isTaken(error)) throw already();
    throw error;
  }
  try {
    await send();
  } catch (error) {
    await InvoiceLetterModel.deleteOne({ _id: doc._id });
    throw error;
  }
  return toLetter(doc);
}

/* ------------------------------------------------------------------ */
/* All invoices                                                         */
/* ------------------------------------------------------------------ */

/** Paid ones are looked up when something is unclear, not every day. */
const PAID_LIMIT = 200;
const OPEN_LIMIT = 2_000;

/**
 * The invoices of the Anfragen in `readable` ({}: all) with what is paid.
 * Open ones all, paid ones the last 200. Empty for who may not see prices.
 */
export async function paymentRows(
  ctx: AccessContext,
  readable: Record<string, unknown>,
  { onlyOpen = false }: { onlyOpen?: boolean } = {}
): Promise<PaymentRow[]> {
  if (!canSeePrices(ctx)) return [];
  await dbConnect();
  const inReadable = Object.keys(readable).length
    ? { submitId: { $in: await SubmitModel.distinct("_id", readable) } }
    : {};
  const issued = {
    ...inReadable,
    "release.state": { $ne: "draft" },
    "content.kind": { $ne: "cancellation" },
    // To another company: whether it is paid stands at „Aufträge“.
    isForJob: { $ne: true },
  };
  const read = (filter: Record<string, unknown>, limit: number) =>
    InvoiceModel.find({ ...issued, ...filter })
      .sort({ issuedOn: -1 })
      .limit(limit)
      .lean<InvoiceInterface[]>();
  const docs = (
    await Promise.all([
      read({ cancelledBy: null, paidAt: null }, OPEN_LIMIT),
      ...(onlyOpen
        ? []
        : [
            read({ cancelledBy: null, paidAt: { $ne: null } }, PAID_LIMIT),
            read({ cancelledBy: { $ne: null } }, PAID_LIMIT),
          ]),
    ])
  ).flat();
  const invoices = docs.map(toInvoice);
  const [accounts, projects] = await Promise.all([
    accountsOf(invoices),
    SubmitModel.find(
      { _id: { $in: invoices.map(({ submitId }) => submitId) } },
      SUBMIT_HEADING_FIELDS
    ).lean<{ _id: unknown; title?: string | null; data?: unknown }[]>(),
  ]);
  const titles = new Map(
    projects.map((project) => [String(project._id), submitHeading(project)])
  );
  return invoices.flatMap((invoice) => {
    const { balance, letters, payments, next } = accounts.get(invoice._id)!;
    // A cancelled one only matters while there is money of the customer.
    if (invoice.cancelledBy && !balance.creditCents) return [];
    if (onlyOpen && !balance.openCents) return [];
    // Nothing was ever to be paid for it.
    if (!balance.owedCents && !payments.length) return [];
    const [last] = letters;
    return [
      {
        submitId: invoice.submitId,
        invoiceId: invoice._id,
        number: invoice.number ?? "",
        project: titles.get(invoice.submitId) ?? "",
        customer: invoice.content.recipient.split("\n")[0],
        issuedOn: invoice.issuedOn ?? "",
        balance,
        next,
        lastLetter: last ? { kind: last.kind, at: last.at } : null,
      },
    ];
  });
}

/** What a line of the bank statement could pay. */
export const openInvoices = (rows: readonly PaymentRow[]): OpenInvoice[] =>
  rows
    .filter(({ balance }) => balance.openCents > 0)
    .map(({ balance, ...row }) => ({
      invoiceId: row.invoiceId,
      submitId: row.submitId,
      number: row.number,
      customer: row.customer,
      openCents: balance.openCents,
    }));
