import { describe, expect, it } from "vitest";
import { TAX_REASONS } from "../../platform/money";
import {
  cancellationOf,
  deductionOf,
  dueDay,
  formatInvoiceNumber,
  invoiceProblems,
  invoiceTotals,
  isReverseCharge,
  openDeductions,
  parseInvoiceContent,
  seriesProblems,
} from "../invoice";
import {
  exampleInvoice,
  invoiceContent,
  invoiceLine,
  ISSUER,
  TODAY,
} from "./exampleInvoice";

const advance = exampleInvoice("1", "RE-2027-0001", {
  kind: "advance",
  lines: [invoiceLine({ quantity: 1, unit: "flat", unitCents: 300_00 })],
});

describe("invoiceTotals", () => {
  it("takes off the Anzahlung with its tax", () => {
    // 1.000 + 20 % = 1.200; minus 300 + 60 = 840 to pay, of which 140 tax.
    expect(
      invoiceTotals(invoiceContent({ deductions: [deductionOf(advance)] }))
    ).toEqual({
      sum: { netCents: 1_000_00, taxCents: 200_00, grossCents: 1_200_00 },
      deducted: { netCents: 300_00, taxCents: 60_00, grossCents: 360_00 },
      due: { netCents: 700_00, taxCents: 140_00, grossCents: 840_00 },
    });
  });

  it("is zero together with its Storno", () => {
    const invoice = exampleInvoice("2", "RE-2027-0002", {
      kind: "final",
      deductions: [deductionOf(advance)],
    });
    const cancelled = invoiceTotals(cancellationOf(invoice));
    expect(cancelled.due.grossCents).toBe(-840_00);
    expect(cancelled.due.taxCents).toBe(-140_00);
  });
});

describe("parseInvoiceContent", () => {
  const options = {
    kind: "full" as const,
    deductible: [deductionOf(advance)],
    today: TODAY,
  };

  it("reads what the editor sends", () => {
    const parsed = parseInvoiceContent(
      {
        ...invoiceContent(),
        customerUid: "atu 123 456 78",
        paymentDays: "30",
        lines: [
          {
            ...invoiceLine(),
            quantity: "2,5",
            unitCents: "120,50",
            price: null,
          },
        ],
      },
      options
    );
    expect(parsed).toMatchObject({
      value: {
        kind: "full",
        customerUid: "ATU12345678",
        paymentDays: 30,
        lines: [
          {
            quantity: 2.5,
            unitCents: 120_50,
            price: { source: "Von Hand eingetragen", asOf: TODAY },
          },
        ],
      },
    });
  });

  it("is a Schlussrechnung as soon as something is taken off", () => {
    const parsed = parseInvoiceContent(
      {
        ...invoiceContent(),
        deductions: [
          // Another amount than the one that was invoiced.
          { ...deductionOf(advance), netCents: 1 },
          { ...deductionOf(advance), invoiceId: "9".repeat(24) },
        ],
      },
      options
    );
    expect(parsed).toMatchObject({
      value: { kind: "final", deductions: [deductionOf(advance)] },
    });
  });

  it("says what is wrong at each field", () => {
    const parsed = parseInvoiceContent(
      {
        ...invoiceContent({ title: "", serviceTo: "2027-01-01" }),
        customerUid: "123",
        paymentDays: "bald",
        tax: { rate: 0, reason: "" },
        lines: [{ ...invoiceLine(), description: "", quantity: 0 }],
        deductions: [{ id: "x", number: "" }],
      },
      options
    );
    expect(Object.keys("errors" in parsed ? parsed.errors : {}).sort()).toEqual(
      [
        "customerUid",
        "deductions.0.day",
        "deductions.0.netCents",
        "deductions.0.number",
        "deductions.0.taxCents",
        "lines.0.description",
        "lines.0.quantity",
        "paymentDays",
        "serviceTo",
        "tax",
        "title",
      ]
    );
  });
});

describe("invoiceProblems", () => {
  const problems = (change = {}, issuer = ISSUER) =>
    invoiceProblems(invoiceContent(change), issuer, TODAY);

  it("finds nothing at a complete invoice", () => {
    expect(problems()).toEqual([]);
  });

  it.each([
    [{ recipient: "Maria Muster" }, /Adresse des Kunden/],
    [{ lines: [] }, /keine Zeile/],
    [{ lines: [invoiceLine({ unitCents: null })] }, /Preis fehlt: „Module“/],
    [{ serviceFrom: null, serviceTo: null }, /Leistungszeitraum fehlt/],
    [{ serviceTo: "2027-03-02" }, /in der Zukunft/],
    [{ tax: { rate: 0, reason: " " } }, /fehlt der Grund/],
    [
      {
        customerType: "company",
        lines: [invoiceLine({ unitCents: 1_000_00 })],
      },
      /UID-Nummer der Firma/,
    ],
  ])("names what is missing: %o", (change, sentence) => {
    expect(problems(change)).toEqual([expect.stringMatching(sentence)]);
  });

  it("wants the data of the company", () => {
    expect(problems({}, { ...ISSUER, uid: "", city: "" })).toEqual([
      expect.stringMatching(/Adresse, UID-Nummer/),
    ]);
  });

  it("asks an Anzahlung for no days", () => {
    expect(
      problems({ kind: "advance", serviceFrom: null, serviceTo: null })
    ).toEqual([]);
  });

  it("wants company and UID for Reverse Charge", () => {
    const tax = { rate: 0 as const, reason: TAX_REASONS.reverseCharge };
    expect(isReverseCharge(tax)).toBe(true);
    expect(problems({ tax })).toHaveLength(2);
    expect(
      problems({ tax, customerType: "company", customerUid: "ATU87654321" })
    ).toEqual([]);
    expect(isReverseCharge({ rate: 0, reason: "Ausfuhrlieferung" })).toBe(
      false
    );
  });
});

describe("seriesProblems", () => {
  it("wants every Anzahlung taken off, and only valid ones", () => {
    const final = exampleInvoice("3", null);
    expect(seriesProblems(final, [final, advance])).toEqual([
      "Anzahlungsrechnung RE-2027-0001 ist noch nicht abgezogen.",
    ]);
    const taken = exampleInvoice("3", null, {
      kind: "final",
      deductions: [deductionOf(advance)],
    });
    expect(seriesProblems(taken, [taken, advance])).toEqual([]);
    const cancelled = {
      ...advance,
      cancelledBy: { invoiceId: "8".repeat(24), number: "X", day: TODAY },
    };
    expect(openDeductions([cancelled])).toEqual([]);
    expect(seriesProblems(taken, [taken, cancelled])).toEqual([
      expect.stringMatching(/gilt nicht mehr/),
    ]);
  });

  it("allows one last invoice", () => {
    const first = exampleInvoice("4", "RE-2027-0004");
    const second = exampleInvoice("5", null);
    expect(seriesProblems(second, [first, second])).toEqual([
      expect.stringMatching(/schon die Rechnung RE-2027-0004/),
    ]);
  });
});

it("writes numbers and dates", () => {
  expect(formatInvoiceNumber("RE", "2027", 4)).toBe("RE-2027-0004");
  expect(formatInvoiceNumber(" ", "2027", 12345)).toBe("2027-12345");
  expect(dueDay("2027-02-20", 14)).toBe("2027-03-06");
});
