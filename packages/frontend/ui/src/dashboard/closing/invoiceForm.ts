/** An invoice while somebody types — pure. */
import type {
  InvoiceContent,
  InvoiceDeduction,
  InvoiceLine,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  centsToInput,
  parseEuro,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import { readNumber } from "@com.synergy/frontend-backend-dashboard/platform/inputs";

export interface LineForm extends Omit<InvoiceLine, "quantity" | "unitCents"> {
  quantity: string;
  unitCents: string;
}

export interface DeductionForm extends Omit<
  InvoiceDeduction,
  "netCents" | "taxCents"
> {
  netCents: string;
  taxCents: string;
}

export interface InvoiceForm extends Omit<
  InvoiceContent,
  "serviceFrom" | "serviceTo" | "paymentDays" | "lines" | "deductions"
> {
  serviceFrom: string;
  serviceTo: string;
  paymentDays: string;
  lines: LineForm[];
  deductions: DeductionForm[];
}

export const formOf = (content: InvoiceContent): InvoiceForm => ({
  ...content,
  serviceFrom: content.serviceFrom ?? "",
  serviceTo: content.serviceTo ?? "",
  paymentDays: String(content.paymentDays),
  lines: content.lines.map((line) => ({
    ...line,
    quantity: String(line.quantity).replace(".", ","),
    unitCents: line.unitCents === null ? "" : centsToInput(line.unitCents),
  })),
  deductions: content.deductions.map((entry) => ({
    ...entry,
    netCents: centsToInput(entry.netCents),
    taxCents: centsToInput(entry.taxCents),
  })),
});

/** Another price was typed: where the old one came from no longer counts. */
export const editInvoiceLine = (
  line: LineForm,
  change: Partial<LineForm>
): LineForm => ({
  ...line,
  ...change,
  ...("unitCents" in change && change.unitCents !== line.unitCents
    ? { price: null }
    : {}),
});

/** What is typed as far as it can be read, for the sums on the page. */
export const readForm = ({
  lines,
  deductions,
  tax,
}: InvoiceForm): Pick<InvoiceContent, "lines" | "deductions" | "tax"> => ({
  tax,
  lines: lines.map((line) => ({
    ...line,
    quantity: readNumber(line.quantity) ?? 0,
    unitCents: parseEuro(line.unitCents),
  })),
  deductions: deductions.map((entry) => ({
    ...entry,
    netCents: parseEuro(entry.netCents) ?? 0,
    taxCents: parseEuro(entry.taxCents) ?? 0,
  })),
});

const newId = () => Math.random().toString(36).slice(2, 12);

export const newInvoiceLine = (): LineForm => ({
  id: newId(),
  description: "",
  detail: "",
  quantity: "1",
  unit: "piece",
  unitCents: "",
  price: null,
});

/** An Anzahlung that was invoiced outside of the dashboard. */
export const newDeduction = (): DeductionForm => ({
  id: newId(),
  label: "Anzahlungsrechnung",
  number: "",
  day: "",
  netCents: "",
  taxCents: "",
  invoiceId: null,
});
