/**
 * The look of every PDF: letterhead, tables, page numbers. Pure; turn the
 * result into a PDF with htmlToPdf.ts, or both at once with companyPdf.ts.
 * Nothing in it is loaded from outside: the logo is part of the page.
 */
import { COLOR_FIELDS, readColor } from "../companies/look";
import { Company, formatIban } from "../platform/company";
import { Html, HtmlValue, markup } from "./html";

/** Nothing but this page and pictures that are part of it. */
const CONTENT_POLICY =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'";

/** `accent`: the line below the letterhead. */
const css = (accent: string) => `
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; color: #1f2937; font: 10pt/1.45 Arial, Helvetica, "Liberation Sans", sans-serif; }
h1 { margin: 0 0 4mm; font-size: 16pt; line-height: 1.2; }
h2 { margin: 7mm 0 2mm; font-size: 11.5pt; line-height: 1.3; break-after: avoid; }
p { margin: 0 0 2.5mm; orphans: 3; widows: 3; }
ul { margin: 0 0 2.5mm; padding-left: 5mm; }
img { max-width: 100%; }
.letterhead { display: flex; justify-content: space-between; gap: 10mm; margin-bottom: 12mm; padding-bottom: 4mm; border-bottom: 0.5mm solid ${accent}; }
.letterhead > div { flex: none; }
.letterhead img { display: block; height: 14mm; width: auto; max-width: 80mm; object-fit: contain; object-position: left top; }
.letterhead .name { font-size: 13pt; font-weight: bold; }
.letterhead .contact { text-align: right; font-size: 8.5pt; color: #4b5563; }
.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10mm; margin-bottom: 9mm; }
.facts { border-collapse: collapse; font-size: 9pt; }
.facts th { padding: 0.4mm 4mm 0.4mm 0; text-align: left; font-weight: normal; color: #4b5563; }
.facts td { padding: 0.4mm 0; text-align: right; }
table.lines { width: 100%; border-collapse: collapse; margin: 2mm 0 4mm; font-size: 9pt; }
table.lines thead { display: table-header-group; }
table.lines tr { break-inside: avoid; }
table.lines th { padding: 1.5mm 1.5mm; border-bottom: 0.4mm solid #1f2937; text-align: left; vertical-align: bottom; }
table.lines td { padding: 1.5mm 1.5mm; border-bottom: 0.1mm solid #d1d5db; vertical-align: top; }
table.lines .right { text-align: right; white-space: nowrap; }
table.lines tfoot { display: table-row-group; }
table.lines tfoot td { border-bottom: none; }
table.lines tfoot tr:last-child td { border-top: 0.4mm solid #1f2937; font-weight: bold; }
.photos { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; }
.photos figure { margin: 0; break-inside: avoid; }
.photos figcaption { margin-top: 1mm; font-size: 8.5pt; color: #4b5563; }
.keep { break-inside: avoid; }
.small { font-size: 8.5pt; color: #4b5563; }
`;

const place = ({ postalCode, city }: Company) =>
  [postalCode, city].filter(Boolean).join(" ");

/** Name or logo at the left, address and contact at the right. */
function letterhead(company: Company, logo: string | null): Html | null {
  const contact = [
    logo ? company.name : "",
    company.street,
    place(company),
    company.phone,
    company.email,
    company.web,
  ].filter(Boolean);
  if (!logo && !company.name && !contact.length) return null;
  const sender = logo
    ? markup`<img src="${logo}" alt="">`
    : markup`<span class="name">${company.name}</span>`;
  return markup`<header class="letterhead">
<div>${sender}</div>
<div class="contact">${contact.map((line) => markup`<div>${line}</div>`)}</div>
</header>`;
}

export interface DocumentPage {
  title: string;
  company: Company;
  /** Data URI (logo.ts); null: the name of the company instead. */
  logo: string | null;
  /** Of the company; without: the standard. */
  accentColor?: string;
  /** Lines of the address the paper goes to. */
  recipient?: readonly string[];
  /** At the right of it: „Nummer“, „Datum“, „Gültig bis“. */
  facts?: readonly (readonly [label: string, value: string])[];
  body: Html;
}

/** The whole paper as one HTML page. */
export function documentPage({
  title,
  company,
  logo,
  accentColor,
  recipient = [],
  facts = [],
  body,
}: DocumentPage): string {
  const address = recipient.filter((line) => line.trim());
  const top = markup`<div class="top">
<div>${address.map((line) => markup`<div>${line}</div>`)}</div>
<table class="facts">${facts.map(
    ([label, value]) => markup`<tr><th>${label}</th><td>${value}</td></tr>`
  )}</table>
</div>`;
  return markup`<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CONTENT_POLICY}">
<title>${title}</title>
<style>${new Html(css(readColor(accentColor) ?? COLOR_FIELDS.accentColor.standard))}</style>
</head>
<body>
${letterhead(company, logo)}
${address.length > 0 || facts.length > 0 ? top : null}
<h1>${title}</h1>
${body}
</body>
</html>`.toString();
}

// Chromium puts the footer into a flex row: without `flex: 1` it is only as wide
// as its text.
const FOOTER_CSS = `
body { margin: 0; width: 100%; color: #4b5563; font: 7pt Arial, Helvetica, "Liberation Sans", sans-serif; }
.foot { flex: 1; display: flex; justify-content: space-between; align-items: flex-end; gap: 8mm; margin: 0 18mm; padding-top: 1.5mm; border-top: 0.1mm solid #d1d5db; }
.page { white-space: nowrap; }
`;

/**
 * What stands at the bottom of every page: „Seite 2 von 5“ and the data of
 * the company. Chromium fills in the two numbers. It takes no styles from the
 * page, so they are all here.
 */
export function documentFooter(company: Company): string {
  const register = [company.registerNumber, company.registerCourt]
    .filter(Boolean)
    .join(", ");
  const facts = [
    company.name,
    company.uid && `UID ${company.uid}`,
    register,
    [
      company.bank,
      company.iban && `IBAN ${formatIban(company.iban)}`,
      company.bic && `BIC ${company.bic}`,
    ]
      .filter(Boolean)
      .join(", "),
  ].filter(Boolean);
  return markup`<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<style>${new Html(FOOTER_CSS)}</style>
</head>
<body>
<div class="foot">
<div>${facts.join(" · ")}</div>
<div class="page">Seite <span class="pageNumber"></span> von <span class="totalPages"></span></div>
</div>
</body>
</html>`.toString();
}

export interface TableColumn {
  label: string;
  /** Numbers and amounts stand at the right. */
  align?: "left" | "right";
  /** CSS width, e.g. "18mm". */
  width?: string;
}

/**
 * A table that repeats its heading on every page. `sums` are the last rows
 * („Netto“, „Umsatzsteuer“, „Gesamt“); the last of them is bold.
 */
export function table({
  columns,
  rows,
  sums = [],
}: {
  columns: readonly TableColumn[];
  rows: readonly (readonly HtmlValue[])[];
  sums?: readonly (readonly [label: string, value: string])[];
}): Html {
  const alignOf = (index: number) =>
    columns[index]?.align === "right" ? "right" : "";
  const heading = columns.map(({ label, width = "" }, index) => {
    const style = /^\d+(\.\d+)?(mm|%)$/.test(width) ? `width:${width}` : "";
    return markup`<th class="${alignOf(index)}" style="${style}">${label}</th>`;
  });
  const row = (cells: readonly HtmlValue[]) =>
    markup`<tr>${cells.map(
      (cell, index) => markup`<td class="${alignOf(index)}">${cell}</td>`
    )}</tr>`;
  const span = Math.max(columns.length - 1, 1);
  const sum = ([label, value]: readonly [string, string]) =>
    markup`<tr><td class="right" colspan="${span}">${label}</td><td class="right">${value}</td></tr>`;
  return markup`<table class="lines">
<thead><tr>${heading}</tr></thead>
<tbody>${rows.map(row)}</tbody>
${sums.length > 0 && markup`<tfoot>${sums.map(sum)}</tfoot>`}
</table>`;
}

/**
 * Pictures, two in a row, with a text below. Only pictures that are part of
 * the page (data URI); anything else is left out.
 */
export const photos = (
  pictures: readonly { dataUri: string; caption?: string }[]
): Html =>
  markup`<div class="photos">${pictures
    .filter(({ dataUri }) => isPictureData(dataUri))
    .map(({ dataUri, caption }) => {
      const text = caption && markup`<figcaption>${caption}</figcaption>`;
      return markup`<figure><img src="${dataUri}" alt="">${text}</figure>`;
    })}</div>`;

export const isPictureData = (uri: string): boolean =>
  /^data:image\/(png|jpeg|webp|svg\+xml);base64,[a-z0-9+/=]+$/i.test(uri);
