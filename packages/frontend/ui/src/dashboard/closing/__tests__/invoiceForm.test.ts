import { describe, expect, it } from "vitest";
import { parseInvoiceContent } from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import type { InvoiceContent } from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import { editInvoiceLine, formOf, readForm } from "../invoiceForm";

const content: InvoiceContent = {
  kind: "full",
  title: "Photovoltaik-Anlage",
  recipient: "Maria Muster\nMusterstraße 1",
  customerType: "private",
  customerUid: "",
  offerNumber: "",
  serviceFrom: "2027-02-01",
  serviceTo: "2027-02-01",
  paymentDays: 14,
  intro: "",
  note: "",
  tax: { rate: 20 },
  lines: [
    {
      id: "a",
      description: "Module",
      detail: "",
      quantity: 2.5,
      unit: "piece",
      unitCents: 1_234_50,
      price: { source: "Musterliste", assumed: true, asOf: "2027-01-01" },
    },
  ],
  deductions: [],
};

describe("invoiceForm", () => {
  it("sends back what it got", () => {
    expect(
      parseInvoiceContent(formOf(content), {
        kind: "full",
        deductible: [],
        today: "2027-03-01",
      })
    ).toEqual({ value: content });
    expect(readForm(formOf(content)).lines[0]).toMatchObject({
      quantity: 2.5,
      unitCents: 1_234_50,
    });
  });

  it("forgets the source of a price only if the price changes", () => {
    const [line] = formOf(content).lines;
    expect(editInvoiceLine(line, { quantity: "3" }).price).toBe(line.price);
    expect(editInvoiceLine(line, { unitCents: "5" }).price).toBeNull();
  });
});
