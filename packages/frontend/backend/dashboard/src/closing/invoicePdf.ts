/**
 * An invoice on paper — pure; invoiceFiles.ts adds letterhead and footer. A
 * draft says so in the title, at the top and in the name of the file.
 */
import { ownBlock, type OwnBlocks } from "../builder/textBlocks";
import { UNITS } from "../material/groups";
import { Html, lines, markup } from "../pdf/html";
import type { DocumentPage } from "../pdf/layout";
import { table, TableColumn } from "../pdf/layout";
import { qrSvg } from "../pdf/qrCode";
import { formatIban } from "../platform/company";
import type { Company } from "../platform/company";
import { formatDay } from "../platform/inputs";
import { formatCents, Tax, Totals } from "../platform/money";
import {
  dueDay,
  formatQuantity,
  Invoice,
  invoiceLineNet,
  invoiceName,
  invoiceTotals,
  servicePeriod,
} from "./invoice";
import { transferText } from "./transferCode";

const COLUMNS: TableColumn[] = [
  { label: "Pos.", width: "10mm" },
  { label: "Bezeichnung" },
  { label: "Menge", align: "right", width: "16mm" },
  { label: "Einheit", width: "18mm" },
  { label: "Einzelpreis", align: "right", width: "26mm" },
  { label: "Netto", align: "right", width: "28mm" },
];

/** At 0 % no tax is shown: the reason stands below instead. */
const sums = (
  { netCents, taxCents, grossCents }: Totals,
  tax: Tax,
  label: string
): (readonly [string, string])[] =>
  tax.rate === 0 && taxCents === 0
    ? [[label, formatCents(grossCents)]]
    : [
        ["Netto", formatCents(netCents)],
        [
          tax.rate === 0 ? "Umsatzsteuer" : `Umsatzsteuer ${tax.rate} %`,
          formatCents(taxCents),
        ],
        [label, formatCents(grossCents)],
      ];

/** How and until when to pay; nothing for a Storno. */
function payment(
  invoice: Invoice,
  company: Company,
  hasCode: boolean
): Html | null {
  const { content, issuedOn } = invoice;
  const { due } = invoiceTotals(content);
  if (content.kind === "cancellation" || due.grossCents <= 0) return null;
  const until =
    content.paymentDays === 0
      ? "sofort"
      : issuedOn
        ? `bis ${formatDay(dueDay(issuedOn, content.paymentDays))}`
        : `innerhalb von ${content.paymentDays} Tagen`;
  const account = company.iban
    ? ` auf das Konto ${formatIban(company.iban)}${company.bic ? `, BIC ${company.bic}` : ""}`
    : "";
  const words = markup`Bitte überweisen Sie ${formatCents(due.grossCents)} ${until}${account}.${
    invoice.number && ` Verwendungszweck: ${invoice.number}`
  }`;
  const code = hasCode ? transferText(invoice, company) : null;
  const svg = code && qrSvg(code);
  return svg
    ? markup`<div class="keep" style="display:flex;align-items:center;gap:5mm"><img alt="" style="width:28mm;height:28mm" src="data:image/svg+xml;base64,${btoa(svg)}"><div><p>${words}</p><p class="small">Oder den Code mit der App Ihrer Bank scannen („Zahlen mit Code“).</p></div></div>`
    : markup`<p>${words}</p>`;
}

/** „Schluss“ and „Fußnote“ of the company. */
export const INVOICE_BLOCKS = ["invoiceClosing", "invoiceFootnote"] as const;

export function invoiceDocument(
  invoice: Invoice,
  company: Company,
  own: OwnBlocks = {},
  /** With a QR code for the transfer. */
  hasCode = false
): Omit<DocumentPage, "company" | "logo"> {
  const { content, cancels, issuedOn, number } = invoice;
  const { tax, deductions, kind } = content;
  const totals = invoiceTotals(content);
  const period = servicePeriod(content);
  const isTaken = deductions.length > 0;
  const values = {
    "kunde.name": content.recipient.split("\n")[0],
    "rechnung.nummer": number,
    "rechnung.titel": content.title,
  };
  return {
    title: invoiceName(invoice),
    recipient: content.recipient.split("\n"),
    facts: [
      ["Nummer", number ?? "Entwurf"],
      ["Datum", issuedOn ? formatDay(issuedOn) : "Entwurf"],
      ...(period ? [["Leistungszeitraum", period] as const] : []),
      ...(content.offerNumber
        ? [["Zu Angebot", content.offerNumber] as const]
        : []),
      ...(content.customerUid
        ? [["Ihre UID", content.customerUid] as const]
        : []),
      ...(company.uid ? [["Unsere UID", company.uid] as const] : []),
    ],
    body: markup`${
      !number &&
      markup`<p><strong>Entwurf: noch keine gültige Rechnung.</strong></p>`
    }
<p><strong>${content.title}</strong></p>
${
  cancels &&
  markup`<p>Diese Rechnung hebt die Rechnung ${cancels.number} vom ${formatDay(cancels.day)} auf. Grund: ${cancels.reason}</p>`
}
${content.intro && markup`<p>${lines(content.intro)}</p>`}
${table({
  columns: COLUMNS,
  rows: content.lines.map((line, index) => [
    index + 1,
    markup`${lines(line.description)}${line.detail && markup`<div class="small">${line.detail}</div>`}`,
    formatQuantity(line.quantity),
    UNITS[line.unit],
    line.unitCents === null ? "fehlt" : formatCents(line.unitCents),
    line.unitCents === null
      ? "fehlt"
      : formatCents(invoiceLineNet(line) as number),
  ]),
  sums: sums(totals.sum, tax, "Gesamt"),
})}
${
  isTaken &&
  markup`<div class="keep"><h2>Schon verrechnet</h2>${table({
    columns: [
      { label: "Rechnung" },
      { label: "Datum", width: "24mm" },
      { label: "Netto", align: "right", width: "28mm" },
      { label: "USt", align: "right", width: "26mm" },
      { label: "Gesamt", align: "right", width: "28mm" },
    ],
    rows: deductions.map((entry) => [
      `${entry.label} ${entry.number}`,
      formatDay(entry.day),
      formatCents(entry.netCents),
      formatCents(entry.taxCents),
      formatCents(entry.netCents + entry.taxCents),
    ]),
  })}
<h2>${kind === "cancellation" ? "Es bleibt" : "Noch zu zahlen"}</h2>${table({
    columns: [{ label: "" }, { label: "", align: "right", width: "36mm" }],
    rows: [],
    sums: sums(totals.due, tax, "Offener Betrag"),
  })}</div>`
}
${tax.rate === 0 && markup`<p>${tax.reason}</p>`}
${content.note && markup`<p>${lines(content.note)}</p>`}
${payment(invoice, company, hasCode)}${
      kind !== "cancellation" && ownBlock(own.invoiceClosing, values)
    }${ownBlock(own.invoiceFootnote, values, { small: true })}`,
  };
}
