import { EMPTY_COMPANY } from "../../platform/company";
import type { Company } from "../../platform/company";
import type { Invoice, InvoiceContent, InvoiceLine } from "../invoice";

export const TODAY = "2027-03-01";

/** An invented company with everything an invoice needs. */
export const ISSUER: Company = {
  ...EMPTY_COMPANY,
  name: "Muster Montagen GmbH",
  street: "Werkstraße 2",
  postalCode: "1000",
  city: "Musterstadt",
  uid: "ATU12345678",
  iban: "AT611904300234573201",
};

export const invoiceLine = (
  change: Partial<InvoiceLine> = {}
): InvoiceLine => ({
  id: "modules",
  description: "Module",
  detail: "Musterwerk 400 W",
  quantity: 10,
  unit: "piece",
  unitCents: 100_00,
  price: { source: "Musterliste", assumed: false, asOf: "2027-01-01" },
  ...change,
});

export const invoiceContent = (
  change: Partial<InvoiceContent> = {}
): InvoiceContent => ({
  kind: "full",
  title: "Photovoltaik-Anlage",
  recipient: "Maria Muster\nMusterstraße 1\n1000 Musterstadt",
  customerType: "private",
  customerUid: "",
  offerNumber: "2027-004",
  serviceFrom: "2027-02-01",
  serviceTo: "2027-02-03",
  paymentDays: 14,
  intro: "",
  note: "",
  tax: { rate: 20 },
  lines: [invoiceLine()],
  deductions: [],
  ...change,
});

/** Released if it has a number, else a draft. */
export const exampleInvoice = (
  id: string,
  number: string | null,
  change: Partial<InvoiceContent> = {},
  more: Partial<Invoice> = {}
): Invoice => {
  const step = {
    by: { kind: "person" as const, userId: "a".repeat(24) },
    at: new Date("2027-03-01T10:00:00Z"),
  };
  return {
    _id: id.repeat(24),
    submitId: "f".repeat(24),
    number,
    issuedOn: number ? TODAY : null,
    release: {
      state: number ? "released" : "draft",
      version: 1,
      writtenBy: [step.by],
      released: number ? step : null,
      sent: null,
      withdrawn: null,
    },
    content: invoiceContent(change),
    issuer: number ? ISSUER : null,
    cancels: null,
    cancelledBy: null,
    pdf: null,
    revision: 0,
    createdAt: step.at,
    updatedAt: step.at,
    ...more,
  };
};
