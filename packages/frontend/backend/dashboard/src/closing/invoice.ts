/**
 * An invoice: what is in it, what the law wants to see on it and how it is
 * corrected — pure; the database is in invoiceStore.ts.
 *
 * - A draft can be changed; released it never changes again. Its number is
 *   given at the release, without gaps (invoiceStore.ts).
 * - A mistake is corrected with a Stornorechnung, which has a number of its
 *   own, and a new invoice.
 * - A Schlussrechnung lists everything and takes off what was invoiced
 *   before, with its tax: otherwise the tax would be owed twice.
 */
import { isKeyOf, Unit, UNITS } from "../material/groups";
import { CUSTOMER_TYPES, CustomerType } from "../offers/calculationValues";
import { asWritten, type Translate } from "../language/translate";
import type { Company } from "../platform/company";
import {
  formatDay,
  isDayKey,
  isDocumentId,
  isObject,
  readNumber,
  readText,
  todayInVienna,
} from "../platform/inputs";
import {
  formatCents,
  isCents,
  parseEuro,
  parseTax,
  sumCents,
  Tax,
  TAX_REASONS,
  timesCents,
  Totals,
  totalsOf,
} from "../platform/money";
import { parseProvenance, Provenance } from "../platform/provenance";
import type { Release } from "../platform/release";

export const INVOICE_KINDS = {
  full: "Rechnung",
  advance: "Anzahlungsrechnung",
  partial: "Teilrechnung",
  final: "Schlussrechnung",
  cancellation: "Stornorechnung",
} as const;
export type InvoiceKind = keyof typeof INVOICE_KINDS;

/** The one that ends the project: needs the closing first. */
export const isLastInvoice = (kind: InvoiceKind): boolean =>
  kind === "full" || kind === "final";

export const INVOICE_LIMITS = {
  title: 160,
  recipient: 500,
  text: 1_500,
  description: 1_000,
  detail: 300,
  offerNumber: 40,
  number: 60,
  lines: 300,
  deductions: 30,
  quantity: 1_000_000,
  paymentDays: 365,
  reason: 300,
} as const;

export interface InvoiceLine {
  id: string;
  description: string;
  detail: string;
  quantity: number;
  unit: Unit;
  /** null: „Preis fehlt“. */
  unitCents: number | null;
  /** Where the price is from; null as long as there is none. */
  price: Provenance | null;
}

/** Something that was invoiced before and is taken off. */
export interface InvoiceDeduction {
  id: string;
  label: string;
  number: string;
  /** Date of that invoice, "YYYY-MM-DD". */
  day: string;
  netCents: number;
  taxCents: number;
  /** null: written outside of the dashboard and typed in. */
  invoiceId: string | null;
}

export interface InvoiceContent {
  kind: InvoiceKind;
  title: string;
  /** Name and address, one per line. */
  recipient: string;
  customerType: CustomerType;
  customerUid: string;
  /** „2027-004“ */
  offerNumber: string;
  /** When the work was done, "YYYY-MM-DD"; the same day twice for one day. */
  serviceFrom: string | null;
  serviceTo: string | null;
  paymentDays: number;
  intro: string;
  note: string;
  tax: Tax;
  lines: InvoiceLine[];
  deductions: InvoiceDeduction[];
}

/** Points to another invoice. */
export interface InvoiceRef {
  invoiceId: string;
  number: string;
  /** "YYYY-MM-DD" */
  day: string;
}

export interface Invoice {
  _id: string;
  submitId: string;
  /** Null until the release. */
  number: string | null;
  /** Rechnungsdatum: the day of the release. */
  issuedOn: string | null;
  release: Release;
  content: InvoiceContent;
  /** The company as it was at the release. */
  issuer: Company | null;
  /** For a Stornorechnung: what it takes back, and why. */
  cancels: (InvoiceRef & { reason: string }) | null;
  /** The Stornorechnung that took this one back. */
  cancelledBy: InvoiceRef | null;
  pdf: { filePath: string; name: string } | null;
  /** Taken over from another program; missing for an own one. */
  isImported?: true;
  revision: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

/** Why there is no PDF and no Stornorechnung for it here. */
export const ONLY_AN_ENTRY =
  "Diese Rechnung ist aus einer Liste übernommen. Das Original liegt in Ihrem früheren Programm.";

/* ------------------------------------------------------------------ */
/* Sums                                                                 */
/* ------------------------------------------------------------------ */

export const invoiceLineNet = (
  line: Pick<InvoiceLine, "unitCents" | "quantity">
): number | null =>
  line.unitCents === null ? null : timesCents(line.unitCents, line.quantity);

export interface InvoiceTotals {
  /** All lines. */
  sum: Totals;
  /** What was invoiced before. */
  deducted: Totals;
  /** What the customer has to pay with this invoice. */
  due: Totals;
}

export function invoiceTotals({
  lines,
  deductions,
  tax,
}: Pick<InvoiceContent, "lines" | "deductions" | "tax">): InvoiceTotals {
  const sum = totalsOf(
    lines.map((line) => invoiceLineNet(line) ?? 0),
    tax
  );
  const netCents = sumCents(deductions.map((entry) => entry.netCents));
  const taxCents = sumCents(deductions.map((entry) => entry.taxCents));
  const deducted = { netCents, taxCents, grossCents: netCents + taxCents };
  return {
    sum,
    deducted,
    due: {
      netCents: sum.netCents - deducted.netCents,
      taxCents: sum.taxCents - deducted.taxCents,
      grossCents: sum.grossCents - deducted.grossCents,
    },
  };
}

/** Released and not taken back. */
export const isValidInvoice = ({
  release,
  cancelledBy,
  content,
}: Pick<Invoice, "release" | "cancelledBy" | "content">): boolean =>
  release.state === "released" &&
  !cancelledBy &&
  content.kind !== "cancellation";

/** Has a number: has to be kept, whatever happened to it since. */
export const isIssued = ({ release }: Pick<Invoice, "release">): boolean =>
  release.state !== "draft";

/** An invoice as the later one takes it off. */
export const deductionOf = (
  invoice: Pick<Invoice, "_id" | "number" | "issuedOn" | "content">
): InvoiceDeduction => {
  const { due } = invoiceTotals(invoice.content);
  return {
    id: `invoice-${invoice._id}`,
    label: INVOICE_KINDS[invoice.content.kind],
    number: invoice.number ?? "",
    day: invoice.issuedOn ?? "",
    netCents: due.netCents,
    taxCents: due.taxCents,
    invoiceId: invoice._id,
  };
};

/** What the last invoice of a project has to take off. */
export const openDeductions = (
  invoices: readonly Invoice[]
): InvoiceDeduction[] =>
  invoices
    .filter(
      (invoice) =>
        isValidInvoice(invoice) &&
        !isLastInvoice(invoice.content.kind) &&
        // Its tax stands only on the original: typed in by hand.
        !invoice.isImported
    )
    .sort((a, b) => (a.number ?? "").localeCompare(b.number ?? ""))
    .map(deductionOf);

/* ------------------------------------------------------------------ */
/* Checking what the editor sends                                       */
/* ------------------------------------------------------------------ */

export type InvoiceErrors = Record<string, string>;

const BY_HAND = "Von Hand eingetragen";
const isLineKey = (value: unknown): value is string =>
  typeof value === "string" && /^[\w:.-]{1,80}$/.test(value);

/** „ATU 123 456 78“ → „ATU12345678“ */
export const readUid = (value: unknown): string =>
  readText(value)
    .replace(/[\s.-]/g, "")
    .toUpperCase();
export const isUid = (uid: string): boolean =>
  uid.startsWith("AT")
    ? /^ATU\d{8}$/.test(uid)
    : /^[A-Z]{2}[A-Z0-9]{2,12}$/.test(uid);

/**
 * The checked content, or a sentence for each wrong field. Half a draft can
 * be saved: what the release needs says `invoiceProblems`. What was invoiced
 * in the dashboard keeps its own amounts.
 */
export function parseInvoiceContent(
  body: unknown,
  {
    kind,
    deductible,
    today = todayInVienna(),
  }: {
    kind: InvoiceKind;
    deductible: readonly InvoiceDeduction[];
    today?: string;
  }
): { value: InvoiceContent } | { errors: InvoiceErrors } {
  const input = isObject(body) ? body : {};
  const errors: InvoiceErrors = {};
  const limited = (field: string, value: unknown, maxLength: number) => {
    const text = readText(value);
    if (text.length > maxLength) {
      errors[field] = `Bitte höchstens ${maxLength} Zeichen.`;
    }
    return text;
  };
  const day = (field: string, value: unknown): string | null => {
    if (!readText(value)) return null;
    if (isDayKey(value)) return value;
    errors[field] = "Bitte ein gültiges Datum wählen.";
    return null;
  };
  const cents = (field: string, value: unknown): number | null => {
    if (typeof value !== "number" && !readText(value)) return null;
    const read = isCents(value) ? value : parseEuro(value);
    if (read === null) {
      errors[field] = "Bitte einen Betrag eintragen, zum Beispiel 120,50.";
    }
    return read;
  };

  const title = limited("title", input.title, INVOICE_LIMITS.title);
  if (!title) errors.title = "Bitte einen Titel eintragen.";
  const customerUid = readUid(input.customerUid);
  if (customerUid && !isUid(customerUid)) {
    errors.customerUid = "Die UID-Nummer sieht so aus: ATU12345678.";
  }
  const paymentDays = readNumber(input.paymentDays);
  if (
    paymentDays === null ||
    !Number.isInteger(paymentDays) ||
    paymentDays < 0 ||
    paymentDays > INVOICE_LIMITS.paymentDays
  ) {
    errors.paymentDays = `Bitte Tage von 0 bis ${INVOICE_LIMITS.paymentDays} eintragen.`;
  }
  const serviceFrom = day("serviceFrom", input.serviceFrom);
  const serviceTo = day("serviceTo", input.serviceTo) ?? serviceFrom;
  if (serviceFrom && serviceTo && serviceTo < serviceFrom) {
    errors.serviceTo = "Das Ende liegt vor dem Beginn.";
  }
  const tax = parseTax(input.tax);
  if ("error" in tax) errors.tax = tax.error;

  const rawLines = Array.isArray(input.lines)
    ? input.lines.filter(isObject)
    : [];
  if (rawLines.length > INVOICE_LIMITS.lines) {
    errors.lines = `Es sind höchstens ${INVOICE_LIMITS.lines} Zeilen möglich.`;
  }
  const ids = new Set<string>();
  const lines = rawLines.slice(0, INVOICE_LIMITS.lines).map((raw, index) => {
    const place = `lines.${index}`;
    if (!isLineKey(raw.id) || ids.has(raw.id)) {
      errors[place] = "Diese Zeile bitte löschen und neu anlegen.";
    } else ids.add(raw.id);
    const description = limited(
      `${place}.description`,
      raw.description,
      INVOICE_LIMITS.description
    );
    if (!description) {
      errors[`${place}.description`] = "Bitte eintragen, was das ist.";
    }
    const typed = readNumber(raw.quantity);
    const quantity = typed === null ? null : Number(typed.toFixed(3));
    if (
      quantity === null ||
      quantity <= 0 ||
      quantity > INVOICE_LIMITS.quantity
    ) {
      errors[`${place}.quantity`] = "Bitte eine Menge über 0 eintragen.";
    }
    if (!isKeyOf(UNITS, raw.unit)) {
      errors[`${place}.unit`] = "Bitte eine Einheit wählen.";
    }
    const unitCents = cents(`${place}.unitCents`, raw.unitCents);
    let price: Provenance | null = null;
    if (unitCents !== null) {
      const known = isObject(raw.price)
        ? parseProvenance(raw.price, today)
        : null;
      price =
        known && "value" in known
          ? known.value
          : { source: BY_HAND, assumed: false, asOf: today };
    }
    return {
      id: String(raw.id),
      description,
      detail: limited(`${place}.detail`, raw.detail, INVOICE_LIMITS.detail),
      quantity: quantity ?? 0,
      unit: isKeyOf(UNITS, raw.unit) ? raw.unit : ("piece" as const),
      unitCents,
      price,
    };
  });

  const rawDeductions = Array.isArray(input.deductions)
    ? input.deductions.filter(isObject).slice(0, INVOICE_LIMITS.deductions)
    : [];
  const deductions = rawDeductions.flatMap((raw, index) => {
    const place = `deductions.${index}`;
    if (isDocumentId(raw.invoiceId)) {
      const known = deductible.find(
        (entry) => entry.invoiceId === raw.invoiceId
      );
      return known ? [known] : [];
    }
    const number = limited(
      `${place}.number`,
      raw.number,
      INVOICE_LIMITS.number
    );
    if (!number) errors[`${place}.number`] = "Bitte die Nummer eintragen.";
    const entryDay = day(`${place}.day`, raw.day);
    if (!entryDay) {
      errors[`${place}.day`] ??= "Bitte das Datum der Rechnung eintragen.";
    }
    const netCents = cents(`${place}.netCents`, raw.netCents);
    const taxCents = cents(`${place}.taxCents`, raw.taxCents);
    if (netCents === null) {
      errors[`${place}.netCents`] ??= "Bitte den Betrag eintragen.";
    }
    if (taxCents === null) {
      errors[`${place}.taxCents`] ??= "Bitte die Steuer eintragen, sonst 0.";
    }
    return [
      {
        id: isLineKey(raw.id) ? raw.id : `deduction-${index}`,
        label:
          limited(`${place}.label`, raw.label, INVOICE_LIMITS.title) ||
          INVOICE_KINDS.advance,
        number,
        day: entryDay ?? "",
        netCents: netCents ?? 0,
        taxCents: taxCents ?? 0,
        invoiceId: null,
      },
    ];
  });

  if (!errors.lines && "tax" in tax) {
    try {
      invoiceTotals({ lines, deductions, tax: tax.tax });
    } catch {
      errors.lines = "Ein Betrag ist zu groß.";
    }
  }
  const texts = {
    recipient: limited("recipient", input.recipient, INVOICE_LIMITS.recipient),
    offerNumber: limited(
      "offerNumber",
      input.offerNumber,
      INVOICE_LIMITS.offerNumber
    ),
    intro: limited("intro", input.intro, INVOICE_LIMITS.text),
    note: limited("note", input.note, INVOICE_LIMITS.text),
  };
  if (Object.keys(errors).length || !("tax" in tax)) return { errors };
  return {
    value: {
      // With something taken off it is a Schlussrechnung.
      kind: isLastInvoice(kind) ? (deductions.length ? "final" : "full") : kind,
      title,
      ...texts,
      customerType: isKeyOf(CUSTOMER_TYPES, input.customerType)
        ? input.customerType
        : "private",
      customerUid,
      serviceFrom,
      serviceTo,
      paymentDays: paymentDays as number,
      tax: tax.tax,
      lines,
      deductions,
    },
  };
}

/* ------------------------------------------------------------------ */
/* What the law wants to see (§ 11 UStG)                                */
/* ------------------------------------------------------------------ */

/** From this sum on, the UID of a company has to be on the invoice. */
export const UID_FROM_CENTS = 10_000_00;

/** The customer owes the tax: their UID has to stand on the invoice. */
export const isReverseCharge = (tax: Tax): boolean =>
  tax.rate === 0 &&
  (Object.values(TAX_REASONS).includes(tax.reason as never) ||
    /reverse|steuerschuld/i.test(tax.reason));

/** What is missing for the release, each in a sentence; empty: ready. */
export function invoiceProblems(
  content: InvoiceContent,
  issuer: Company,
  today: string = todayInVienna()
): string[] {
  const problems: string[] = [];
  const { kind, lines, tax, customerType, customerUid } = content;

  const company = [
    !issuer.name && "Name der Firma",
    !(issuer.street && issuer.postalCode && issuer.city) && "Adresse",
    !issuer.uid && "UID-Nummer",
  ].filter(Boolean);
  if (company.length) {
    problems.push(
      `Unter „Einstellungen“ → „Firmendaten“ fehlt: ${company.join(", ")}.`
    );
  }
  if (content.recipient.split("\n").filter((line) => line.trim()).length < 2) {
    problems.push("Name und Adresse des Kunden fehlen.");
  }
  if (!lines.length) problems.push("Es gibt noch keine Zeile.");
  const withoutPrice = lines.filter((line) => line.unitCents === null);
  if (withoutPrice.length) {
    problems.push(
      `Preis fehlt: ${withoutPrice
        .slice(0, 3)
        .map(({ description }) => `„${description.slice(0, 60)}“`)
        .join(", ")}${withoutPrice.length > 3 ? " …" : ""}.`
    );
  }
  // An Anzahlung is asked for before the work.
  if (kind !== "advance") {
    if (!content.serviceFrom || !content.serviceTo) {
      problems.push("Der Leistungszeitraum fehlt.");
    } else if (content.serviceTo > today) {
      problems.push("Der Leistungszeitraum liegt in der Zukunft.");
    }
  }
  if (tax.rate === 0 && !tax.reason.trim()) {
    problems.push("Bei 0 % Umsatzsteuer fehlt der Grund.");
  }
  if (isReverseCharge(tax)) {
    if (customerType !== "company") {
      problems.push(
        "Reverse Charge gibt es nur bei Firmen. Bitte den Kunden oder die Umsatzsteuer prüfen."
      );
    }
    if (!customerUid) {
      problems.push("Bei Reverse Charge fehlt die UID-Nummer des Kunden.");
    }
  } else if (
    customerType === "company" &&
    !customerUid &&
    Math.abs(invoiceTotals(content).sum.grossCents) > UID_FROM_CENTS
  ) {
    problems.push(
      `Über ${formatCents(UID_FROM_CENTS)} fehlt die UID-Nummer der Firma.`
    );
  }
  return problems;
}

/** Problems between this invoice and the others of the same Anfrage. */
export function seriesProblems(
  { _id, content }: Pick<Invoice, "_id" | "content">,
  invoices: readonly Invoice[]
): string[] {
  const others = invoices.filter((invoice) => invoice._id !== _id);
  const problems: string[] = [];
  const last = others.find(
    (invoice) =>
      isValidInvoice(invoice) &&
      isLastInvoice(invoice.content.kind) &&
      !invoice.isImported
  );
  if (last) {
    problems.push(
      `Für dieses Projekt gibt es schon die ${INVOICE_KINDS[last.content.kind]} ${last.number}. Stornieren Sie sie zuerst.`
    );
  }
  if (!isLastInvoice(content.kind)) return problems;
  const open = openDeductions(others);
  const taken = new Set(content.deductions.map(({ invoiceId }) => invoiceId));
  for (const entry of open) {
    if (!taken.has(entry.invoiceId)) {
      problems.push(`${entry.label} ${entry.number} ist noch nicht abgezogen.`);
    }
  }
  for (const entry of content.deductions) {
    if (
      entry.invoiceId &&
      !open.some(({ invoiceId }) => invoiceId === entry.invoiceId)
    ) {
      problems.push(
        `${entry.label} ${entry.number} gilt nicht mehr. Bitte den Abzug löschen.`
      );
    }
  }
  return problems;
}

/** Something to know, but no reason to stop. */
export function invoiceHints(
  content: InvoiceContent,
  issuer: Company
): string[] {
  const hints: string[] = [];
  if (!issuer.iban) {
    hints.push("In den Firmendaten steht keine IBAN für die Überweisung.");
  }
  const assumed = content.lines.filter((line) => line.price?.assumed);
  if (assumed.length) {
    hints.push(
      assumed.length === 1
        ? "Ein Preis ist nur eine Annahme."
        : `${assumed.length} Preise sind nur Annahmen.`
    );
  }
  if (invoiceTotals(content).due.grossCents < 0) {
    hints.push("Es ist mehr abgezogen, als verrechnet wird: ein Guthaben.");
  }
  return hints;
}

/* ------------------------------------------------------------------ */
/* Number, dates, correction                                            */
/* ------------------------------------------------------------------ */

/** „RE-2027-0004“ */
export const formatInvoiceNumber = (
  prefix: string,
  year: string,
  count: number
): string =>
  [prefix.trim(), year, String(count).padStart(4, "0")]
    .filter(Boolean)
    .join("-");

/** Last day to pay. */
export function dueDay(issuedOn: string, paymentDays: number): string {
  const date = new Date(`${issuedOn}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + paymentDays);
  return date.toISOString().slice(0, 10);
}

/** „03.02.2027“ or „03.02.2027 bis 05.02.2027“ */
export const servicePeriod = ({
  serviceFrom,
  serviceTo,
}: Pick<InvoiceContent, "serviceFrom" | "serviceTo">): string =>
  !serviceFrom
    ? ""
    : !serviceTo || serviceTo === serviceFrom
      ? formatDay(serviceFrom)
      : `${formatDay(serviceFrom)} bis ${formatDay(serviceTo)}`;

export const invoiceName = (
  { number, content }: Pick<Invoice, "number" | "content">,
  t: Translate = asWritten
): string => `${t(INVOICE_KINDS[content.kind])} ${number ?? t("(Entwurf)")}`;

export const invoiceFilename = ({
  number,
  content,
}: Pick<Invoice, "number" | "content">): string =>
  `${INVOICE_KINDS[content.kind]} ${number ?? "Entwurf"}.pdf`;

/** Everything of an invoice with the opposite sign. */
export const cancellationOf = (
  invoice: Pick<Invoice, "number" | "content">
): InvoiceContent => ({
  ...invoice.content,
  kind: "cancellation",
  title: `Storno der ${invoiceName(invoice)}`.slice(0, INVOICE_LIMITS.title),
  intro: "",
  note: "",
  paymentDays: 0,
  lines: invoice.content.lines.map((line) => ({
    ...line,
    quantity: -line.quantity,
  })),
  deductions: invoice.content.deductions.map((entry) => ({
    ...entry,
    netCents: -entry.netCents,
    taxCents: -entry.taxCents,
  })),
});

export const formatQuantity = (quantity: number): string =>
  quantity.toLocaleString("de-AT", {
    maximumFractionDigits: 3,
    useGrouping: false,
  });

/** „3 Stück à 120,00 €“ */
export const lineWords = (
  line: InvoiceLine,
  t: Translate = asWritten
): string =>
  `${formatQuantity(line.quantity)} ${t(UNITS[line.unit])}${
    line.unitCents === null
      ? `, ${t("Preis fehlt")}`
      : line.unit === "flat" && line.quantity === 1
        ? ""
        : ` à ${formatCents(line.unitCents)}`
  }`;
