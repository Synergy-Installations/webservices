/**
 * Released invoices for another program — pure. The format is behind an
 * adapter: a program that reads something else gets an entry in
 * INVOICE_EXPORTS, and nothing around it changes.
 */
import { UNITS } from "../material/groups";
import { CUSTOMER_TYPES } from "../offers/calculationValues";
import {
  dueDay,
  Invoice,
  INVOICE_KINDS,
  invoiceLineNet,
  InvoiceTotals,
  invoiceTotals,
  isIssued,
} from "./invoice";

export interface ExportFile {
  name: string;
  type: string;
  content: string;
}

export interface InvoiceExport {
  label: string;
  build(invoices: readonly Invoice[]): ExportFile[];
}

/** Opens with the right letters in Excel. */
export const BOM = "\ufeff";

/**
 * A text for a CSV that is opened in Excel: quoted if it has to be, and
 * never read as a formula.
 */
export function csvText(value: string): string {
  // „-120,50“ on its own is only a number.
  const isRisky = /^[=+\-@\t\r]/.test(value) && !/^-\d+(,\d+)?$/.test(value);
  const safe = isRisky ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** 123450 → „1234,50“: a number for Excel, not a text. */
export const amount = (cents: number | null): string =>
  cents === null
    ? ""
    : `${cents < 0 ? "-" : ""}${Math.floor(Math.abs(cents) / 100)},${String(
        Math.abs(cents) % 100
      ).padStart(2, "0")}`;

const quantityText = (quantity: number): string =>
  String(quantity).replace(".", ",");

type Cell = { text: string } | { raw: string };
const text = (value: string | null | undefined): Cell => ({
  text: value ?? "",
});
const raw = (value: string): Cell => ({ raw: value });

const csv = (head: readonly string[], rows: readonly Cell[][]): string =>
  BOM +
  [
    head.join(";"),
    ...rows.map((row) =>
      row
        .map((cell) => ("raw" in cell ? cell.raw : csvText(cell.text)))
        .join(";")
    ),
  ].join("\r\n") +
  "\r\n";

const amounts = (totals: InvoiceTotals): Cell[] =>
  [totals.sum, totals.deducted, totals.due].flatMap((part) => [
    raw(amount(part.netCents)),
    raw(amount(part.taxCents)),
    raw(amount(part.grossCents)),
  ]);

const HEAD = [
  "Rechnungsnummer",
  "Art",
  "Rechnungsdatum",
  "Fällig am",
  "Leistung von",
  "Leistung bis",
  "Kunde und Adresse",
  "Kundenart",
  "UID des Kunden",
  "Angebot",
  "Titel",
  "Steuersatz",
  "Grund bei 0 %",
  "Netto",
  "USt",
  "Brutto",
  "Abzug netto",
  "Abzug USt",
  "Abzug brutto",
  "Offen netto",
  "Offen USt",
  "Offen brutto",
  "Storniert",
  "Storno zu",
];

const headRow = (invoice: Invoice): Cell[] => {
  const { content, issuedOn } = invoice;
  return [
    text(invoice.number),
    text(INVOICE_KINDS[content.kind]),
    raw(issuedOn ?? ""),
    raw(issuedOn ? dueDay(issuedOn, content.paymentDays) : ""),
    raw(content.serviceFrom ?? ""),
    raw(content.serviceTo ?? ""),
    text(
      content.recipient
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .join(", ")
    ),
    text(CUSTOMER_TYPES[content.customerType]),
    text(content.customerUid),
    text(content.offerNumber),
    text(content.title),
    raw(String(content.tax.rate)),
    text(content.tax.rate === 0 ? content.tax.reason : ""),
    ...amounts(invoiceTotals(content)),
    text(invoice.cancelledBy?.number ?? ""),
    text(invoice.cancels?.number ?? ""),
  ];
};

const LINE_HEAD = [
  "Rechnungsnummer",
  "Position",
  "Bezeichnung",
  "Zusatz",
  "Menge",
  "Einheit",
  "Einzelpreis netto",
  "Netto",
  "Steuersatz",
  "Preis aus",
  "Annahme",
  "Preis vom",
];

const lineRows = ({ number, content }: Invoice): Cell[][] =>
  content.lines.map((line, index) => [
    text(number),
    raw(String(index + 1)),
    text(line.description),
    text(line.detail),
    raw(quantityText(line.quantity)),
    text(UNITS[line.unit]),
    raw(amount(line.unitCents)),
    raw(amount(invoiceLineNet(line))),
    raw(String(content.tax.rate)),
    text(line.price?.source),
    text(line.price ? (line.price.assumed ? "ja" : "nein") : ""),
    raw(line.price?.asOf ?? ""),
  ]);

/** „RE-2027-0004“ or „3 Rechnungen“, safe for a file name. */
const nameOf = (invoices: readonly Invoice[]): string =>
  invoices.length === 1
    ? (invoices[0].number ?? "").replace(/[^\w-]/g, "_")
    : `${invoices.length}_Rechnungen`;

const CSV_TYPE = "text/csv;charset=utf-8";

export const INVOICE_EXPORTS = {
  csv: {
    label: "CSV für Excel",
    build: (invoices) => [
      {
        name: `${nameOf(invoices)}_Kopf.csv`,
        type: CSV_TYPE,
        content: csv(HEAD, invoices.map(headRow)),
      },
      {
        name: `${nameOf(invoices)}_Positionen.csv`,
        type: CSV_TYPE,
        content: csv(LINE_HEAD, invoices.flatMap(lineRows)),
      },
    ],
  },
} as const satisfies Record<string, InvoiceExport>;
export type InvoiceExportKey = keyof typeof INVOICE_EXPORTS;

/** Only what was released leaves the house; a draft has no number. */
export function exportInvoices(
  format: InvoiceExportKey,
  invoices: readonly Invoice[]
): { files: ExportFile[] } | { error: string } {
  if (
    !invoices.length ||
    !invoices.every((one) => isIssued(one) && one.number)
  ) {
    return {
      error: "Erst nach der Freigabe lässt sich die Rechnung ausgeben.",
    };
  }
  return { files: INVOICE_EXPORTS[format].build(invoices) };
}
