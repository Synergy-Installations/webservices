import { describe, expect, it } from "vitest";
import { TAX_REASONS } from "../../platform/money";
import { cancellationOf, deductionOf } from "../invoice";
import { csvText, exportInvoices } from "../invoiceExport";
import { invoiceDocument } from "../invoicePdf";
import { exampleInvoice, invoiceLine, ISSUER } from "./exampleInvoice";

const textOf = (invoice: Parameters<typeof invoiceDocument>[0]) => {
  const page = invoiceDocument(invoice, ISSUER);
  return JSON.stringify(page).replace(/\u00a0/g, " ");
};

describe("invoiceDocument", () => {
  it("shows what the law wants", () => {
    const text = textOf(exampleInvoice("1", "RE-2027-0001"));
    for (const part of [
      "Rechnung RE-2027-0001",
      "01.03.2027",
      "Maria Muster",
      "01.02.2027 bis 03.02.2027",
      "ATU12345678",
      "Umsatzsteuer 20 %",
      "1.200,00",
      "bis 15.03.2027",
    ]) {
      expect(text).toContain(part);
    }
    expect(text).not.toContain("Entwurf");
  });

  it("says that a draft is a draft", () => {
    const text = textOf(exampleInvoice("1", null));
    expect(text).toContain("Rechnung (Entwurf)");
    expect(text).toContain("noch keine gültige Rechnung");
  });

  it("shows no tax at 0 %, but the reason and both UID numbers", () => {
    const text = textOf(
      exampleInvoice("1", "RE-2027-0001", {
        customerType: "company",
        customerUid: "ATU87654321",
        tax: { rate: 0, reason: TAX_REASONS.reverseCharge },
      })
    );
    expect(text).toContain(TAX_REASONS.reverseCharge);
    expect(text).toContain("ATU87654321");
    expect(text).not.toContain("Umsatzsteuer 0");
  });

  it("lists what was taken off, and why a Storno exists", () => {
    const advance = exampleInvoice("1", "RE-2027-0001", { kind: "advance" });
    const final = exampleInvoice("2", "RE-2027-0002", {
      kind: "final",
      lines: [invoiceLine({ quantity: 20 })],
      deductions: [deductionOf(advance)],
    });
    expect(textOf(final)).toContain("Anzahlungsrechnung RE-2027-0001");
    const storno = exampleInvoice("3", "RE-2027-0003", cancellationOf(final), {
      cancels: {
        invoiceId: final._id,
        number: "RE-2027-0002",
        day: "2027-03-01",
        reason: "Falsche Menge",
      },
    });
    const text = textOf(storno);
    expect(text).toContain("RE-2027-0002 vom 01.03.2027");
    expect(text).toContain("Falsche Menge");
    expect(text).not.toContain("Bitte überweisen");
  });

  it("escapes what somebody typed", () => {
    const text = textOf(
      exampleInvoice("1", "RE-2027-0001", {
        note: "<script>alert(1)</script>",
      })
    );
    expect(text).not.toContain("<script>");
  });
});

describe("exportInvoices", () => {
  const released = exampleInvoice("1", "RE-2027-0001", {
    lines: [
      invoiceLine({ quantity: 2.5, description: 'Kabel; "rot"' }),
      invoiceLine({ id: "b", description: "=SUMME(A1)", unitCents: 9 }),
    ],
  });

  it("writes one row per line and one for the invoice", () => {
    const result = exportInvoices("csv", [released]);
    if ("error" in result) throw new Error(result.error);
    const [head, lines] = result.files;
    expect(result.files.map(({ name }) => name)).toEqual([
      "RE-2027-0001_Kopf.csv",
      "RE-2027-0001_Positionen.csv",
    ]);
    const rows = (content: string) =>
      content.replace("\ufeff", "").trimEnd().split("\r\n");
    expect(rows(head.content)).toHaveLength(2);
    expect(rows(head.content)[1]).toContain(
      ";20;;250,90;50,18;301,08;0,00;0,00;0,00;250,90;50,18;301,08;;"
    );
    const [title, first, second] = rows(lines.content);
    expect(first.replace('Kabel; ""rot""', "Kabel").split(";")).toHaveLength(
      title.split(";").length
    );
    expect(first).toContain(
      '"Kabel; ""rot""";Musterwerk 400 W;2,5;Stück;100,00;250,00;20'
    );
    // Excel must not calculate with a text somebody typed.
    expect(second).toContain(";'=SUMME(A1);");
  });

  it("gives nothing out before the release", () => {
    expect(exportInvoices("csv", [exampleInvoice("1", null)])).toHaveProperty(
      "error"
    );
    expect(exportInvoices("csv", [])).toHaveProperty("error");
  });

  it("keeps line breaks inside of one cell", () => {
    expect(csvText("a\nb")).toBe('"a\nb"');
    expect(csvText("-5 °C")).toBe("'-5 °C");
  });
});
