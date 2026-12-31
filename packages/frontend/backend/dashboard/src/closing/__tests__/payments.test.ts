import { describe, expect, it } from "vitest";
import {
  balanceOf,
  type DunningRules,
  type InvoiceLetter,
  nextLetter,
  openSum,
  paidOn,
  parsePayment,
  type PaymentRow,
  parseTermDay,
  rowsIn,
} from "../payments";
import { transferText } from "../transferCode";
import { exampleInvoice, ISSUER } from "./exampleInvoice";

/** 1.200 € with tax, to pay until 15.03.2027. */
const invoice = exampleInvoice("1", "2027-0012");
const DUE = "2027-03-15";
const RULES: DunningRules = {
  reminderDays: 7,
  firstDays: 14,
  secondDays: 14,
  termDays: 10,
  charges: false,
  chargeAmount: 10,
};
const letter = (
  kind: InvoiceLetter["kind"],
  day: string,
  more: Partial<InvoiceLetter> = {}
) => ({ kind, at: `${day}T09:00:00Z`, chargeCents: 0, termDay: null, ...more });

describe("balanceOf", () => {
  const of = (cents: number[], today = "2027-03-10", charge = 0) =>
    balanceOf(
      invoice,
      cents.map((value) => ({ cents: value })),
      charge ? [{ chargeCents: charge }] : [],
      today
    );

  it("knows open, partly, overdue, paid and too much", () => {
    expect(of([])).toMatchObject({
      state: "open",
      openCents: 1_200_00,
      dueDay: DUE,
    });
    expect(of([200_00])).toMatchObject({
      state: "partly",
      openCents: 1_000_00,
    });
    expect(of([200_00], DUE)).toMatchObject({ state: "partly" });
    expect(of([200_00], "2027-03-16")).toMatchObject({ state: "overdue" });
    expect(of([200_00, 1_000_00], "2027-03-16")).toMatchObject({
      state: "paid",
      openCents: 0,
    });
    expect(of([1_300_00])).toMatchObject({
      state: "credit",
      creditCents: 100_00,
    });
    // The money went back.
    expect(of([1_300_00, -100_00])).toMatchObject({ state: "paid" });
  });

  it("asks for the Spesen, but does not need them", () => {
    expect(of([], DUE, 20_00).openCents).toBe(1_220_00);
    expect(of([1_200_00], DUE, 20_00)).toMatchObject({
      state: "paid",
      openCents: 0,
    });
    expect(of([1_220_00], DUE, 20_00).creditCents).toBe(0);
  });

  it("owes nothing after a Storno; what was paid is too much", () => {
    const cancelled = {
      ...invoice,
      cancelledBy: { invoiceId: "2", number: "2027-0013", day: DUE },
    };
    expect(balanceOf(cancelled, [], [], "2027-04-01").state).toBe("paid");
    expect(balanceOf(cancelled, [{ cents: 50_00 }], [], DUE)).toMatchObject({
      state: "credit",
      creditCents: 50_00,
    });
  });
});

describe("paidOn", () => {
  it("is the day of the last payment, once all is there", () => {
    const payments = [
      { cents: 700_00, day: "2027-03-12" },
      { cents: 500_00, day: "2027-03-09" },
    ];
    expect(paidOn(1_200_00, payments)).toBe("2027-03-12");
    expect(paidOn(1_200_00, payments.slice(1))).toBeNull();
    expect(paidOn(0, [])).toBeNull();
  });
});

describe("nextLetter", () => {
  const next = (
    letters: ReturnType<typeof letter>[],
    today: string,
    rules = RULES
  ) =>
    nextLetter(balanceOf(invoice, [], letters, today), letters, rules, today);

  it("suggests one after the other", () => {
    expect(next([letter("invoice", "2027-03-01")], "2027-03-21")).toMatchObject(
      { kind: "reminder", from: "2027-03-22", isDue: false }
    );
    expect(next([], "2027-03-22")).toMatchObject({
      kind: "reminder",
      isDue: true,
      termDay: "2027-04-01",
    });
    const reminder = letter("reminder", "2027-03-22", {
      termDay: "2027-04-01",
    });
    expect(next([reminder], "2027-04-04")).toMatchObject({
      kind: "first",
      from: "2027-04-05",
      isDue: false,
    });
    const first = letter("first", "2027-04-05");
    expect(next([reminder, first], "2027-04-19")).toMatchObject({
      kind: "second",
      isDue: true,
    });
    expect(
      next([reminder, first, letter("second", "2027-04-19")], "2027-06-01")
    ).toBeNull();
  });

  it("waits until the term it gave is over", () => {
    expect(
      next(
        [letter("reminder", "2027-03-22", { termDay: "2027-04-30" })],
        "2027-04-20"
      )
    ).toMatchObject({ from: "2027-05-01", isDue: false });
  });

  it("asks for Spesen only if they are switched on, and not at first", () => {
    const rules = { ...RULES, charges: true, chargeAmount: 12.5 };
    expect(next([], "2027-04-01")?.chargeCents).toBe(0);
    expect(next([], "2027-04-01", rules)?.chargeCents).toBe(0);
    const reminder = letter("reminder", "2027-03-22");
    expect(next([reminder], "2027-04-20", rules)?.chargeCents).toBe(12_50);
    expect(next([reminder], "2027-04-20")?.chargeCents).toBe(0);
  });

  it("suggests nothing for a paid invoice", () => {
    const paid = balanceOf(invoice, [{ cents: 1_200_00 }], [], "2027-05-01");
    expect(nextLetter(paid, [], RULES, "2027-05-01")).toBeNull();
  });
});

describe("what the page sends", () => {
  it("reads a payment", () => {
    expect(
      parsePayment({ cents: "1.234,50", day: "2027-03-02", note: " bar " }, DUE)
    ).toEqual({ value: { cents: 1_234_50, day: "2027-03-02", note: "bar" } });
    expect(parsePayment({ cents: "0", day: "2027-04-02" }, DUE)).toEqual({
      errors: {
        cents: expect.any(String),
        day: "Der Tag liegt in der Zukunft.",
      },
    });
  });

  it("wants a term that is still to come", () => {
    expect(parseTermDay("2027-03-16", DUE)).toEqual({ value: "2027-03-16" });
    expect(parseTermDay(DUE, DUE)).toHaveProperty("error");
    expect(parseTermDay("bald", DUE)).toHaveProperty("error");
  });
});

describe("the list", () => {
  const row = (number: string, cents: number[], today: string) =>
    ({
      number,
      issuedOn: "2027-03-01",
      balance: balanceOf(
        invoice,
        cents.map((value) => ({ cents: value })),
        [],
        today
      ),
    }) as PaymentRow;
  const rows = [
    row("1", [], "2027-03-10"),
    row("2", [100_00], "2027-04-10"),
    row("3", [1_200_00], "2027-04-10"),
    row("4", [1_500_00], "2027-04-10"),
  ];

  it("sorts into the views", () => {
    const numbers = (view: Parameters<typeof rowsIn>[0]) =>
      rowsIn(view, rows).map(({ number }) => number);
    expect(numbers("overdue")).toEqual(["2"]);
    expect(numbers("open")).toEqual(["1", "2"]);
    // What has to go back first.
    expect(numbers("paid")).toEqual(["4", "3"]);
    expect(openSum(rowsIn("open", rows))).toBe("2.300,00 €");
  });
});

describe("transferText", () => {
  it("is what the app of the bank expects", () => {
    expect(transferText(invoice, { ...ISSUER, bic: "ABCDATWW" })).toBe(
      "BCD\n002\n1\nSCT\nABCDATWW\nMuster Montagen GmbH\nAT611904300234573201\nEUR1200.00\n\n\n2027-0012"
    );
  });

  it("is not there without an account, a number or an amount", () => {
    expect(transferText(invoice, { ...ISSUER, iban: "" })).toBeNull();
    expect(transferText({ ...invoice, number: null }, ISSUER)).toBeNull();
    expect(
      transferText(
        exampleInvoice("3", "2027-0014", { kind: "cancellation" }),
        ISSUER
      )
    ).toBeNull();
    expect(
      transferText(exampleInvoice("4", "2027-0015", { lines: [] }), ISSUER)
    ).toBeNull();
  });
});
