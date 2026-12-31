/**
 * The first draft of an invoice out of what the dashboard knows — pure. The
 * office changes it afterwards; nothing here is released by itself.
 */
import type { Offer } from "../offers/offer";
import { offerTotals } from "../offers/lines";
import { OFFER_GROUPS } from "../material/groups";
import { percentOf } from "../platform/money";
import { todayInVienna } from "../platform/inputs";
import { DecidedRow } from "./comparison";
import {
  InvoiceContent,
  InvoiceDeduction,
  InvoiceLine,
  invoiceName,
} from "./invoice";

export interface InvoiceStart {
  offer: Pick<Offer, "number" | "content" | "answer"> | null;
  /** Name and address out of the Anfrage, if there is no offer. */
  recipient: string;
  /** Days with work, in order. */
  days: readonly string[];
  paymentDays: number;
  /** Written by the company, for every new invoice. */
  intro?: string;
}

const base = (
  start: InvoiceStart
): Omit<InvoiceContent, "kind" | "title" | "lines"> => ({
  recipient: start.offer?.content.recipient || start.recipient,
  customerType: start.offer?.content.customerType ?? "private",
  customerUid: "",
  offerNumber: start.offer?.number ?? "",
  serviceFrom: null,
  serviceTo: null,
  paymentDays: start.paymentDays,
  intro: start.intro ?? "",
  note: "",
  tax: start.offer?.content.tax ?? { rate: 20 },
  deductions: [],
});

const titleOf = (start: InvoiceStart, fallback: string): string =>
  start.offer?.content.title || fallback;

/** The last invoice: what was decided line by line, minus what came before. */
export function finalDraft(
  start: InvoiceStart,
  rows: readonly DecidedRow[],
  deductions: readonly InvoiceDeduction[]
): InvoiceContent {
  const lines = rows.flatMap((row): InvoiceLine[] =>
    row.billed && row.billed > 0
      ? [
          {
            id: row.key,
            description: row.name,
            detail: row.detail,
            quantity: row.billed,
            unit: row.unit,
            unitCents: row.unitCents,
            price: row.price,
          },
        ]
      : []
  );
  return {
    ...base(start),
    kind: deductions.length ? "final" : "full",
    title: titleOf(start, "Montage"),
    serviceFrom: start.days[0] ?? null,
    serviceTo: start.days[start.days.length - 1] ?? null,
    lines,
    deductions: [...deductions],
  };
}

/** `percent` of the offer as one line. */
export function advanceDraft(
  start: InvoiceStart & { offer: NonNullable<InvoiceStart["offer"]> },
  percent: number
): InvoiceContent {
  const { offer } = start;
  const { netCents } = offerTotals(offer.content.lines, offer.content.tax);
  const words = percent.toLocaleString("de-AT", { maximumFractionDigits: 2 });
  return {
    ...base(start),
    kind: "advance",
    title: titleOf(start, "Anzahlung"),
    lines: [
      {
        id: "advance",
        description: `Anzahlung ${words} %${offer.number ? ` laut Angebot ${offer.number}` : ""}`,
        detail: "",
        quantity: 1,
        unit: "flat",
        unitCents: percentOf(netCents, percent),
        price: {
          source: `Angebot ${offer.number ?? ""}`.trim(),
          assumed: false,
          asOf: offer.answer
            ? todayInVienna(new Date(offer.answer.at))
            : todayInVienna(),
        },
      },
    ],
  };
}

/** All lines of the offer; the office takes out what is not done yet. */
export const partialDraft = (
  start: InvoiceStart & { offer: NonNullable<InvoiceStart["offer"]> }
): InvoiceContent => ({
  ...base(start),
  kind: "partial",
  title: titleOf(start, "Teilleistung"),
  serviceFrom: start.days[0] ?? null,
  serviceTo: start.days[start.days.length - 1] ?? null,
  lines: start.offer.content.lines
    .filter((line) => !line.optional)
    .map((line) => ({
      id: `offer:${line.id}`,
      description: line.description,
      detail: line.type || OFFER_GROUPS[line.group],
      quantity: line.quantity,
      unit: line.unit,
      unitCents: line.unitCents,
      price: line.price,
    })),
});

/** The same again after a Storno, to be corrected. */
export const correctedDraft = (
  cancelled: { number: string | null; content: InvoiceContent },
  deductions: readonly InvoiceDeduction[],
  /** What every invoice of the company begins with: not typed for this one. */
  startIntro = ""
): InvoiceContent => {
  const { content } = cancelled;
  const isLast = content.kind === "full" || content.kind === "final";
  const typed = content.deductions.filter((entry) => !entry.invoiceId);
  const all = isLast ? [...deductions, ...typed] : [];
  return {
    ...content,
    kind: isLast ? (all.length ? "final" : "full") : content.kind,
    intro:
      content.intro && content.intro !== startIntro
        ? content.intro
        : [
            cancelled.number ? `Ersetzt die ${invoiceName(cancelled)}.` : "",
            startIntro,
          ]
            .filter(Boolean)
            .join("\n"),
    deductions: all,
  };
};
