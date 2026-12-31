import { describe, expect, it } from "vitest";
import { PRICE_SOURCES } from "../../material/priceSource";
import {
  type BankMapping,
  type BankRow,
  namesInvoice,
  type OpenInvoice,
  parseBankStatement,
  parseChoices,
  readBankAmount,
  readBankDay,
  suggestBankMapping,
  suggestInvoices,
} from "../bankStatement";

const tableOf = (content: string) => {
  const read = PRICE_SOURCES.file.read(content);
  if ("error" in read) throw new Error(read.error);
  return read.table;
};
const rowsOf = (content: string, mapping?: BankMapping): BankRow[] => {
  const parsed = parseBankStatement({
    kind: "file",
    content,
    mapping: mapping ?? suggestBankMapping(tableOf(content)),
  });
  if ("error" in parsed) throw new Error(parsed.error);
  return parsed.value.rows;
};

const WITH_HEAD = `Buchungsdatum;Partnername;Partner IBAN;Betrag;Währung;Zahlungsreferenz;Verwendungszweck
03.03.2027;Maria Muster;AT00;1.200,00;EUR;;Rechnung 2027-0012
04.03.2027;Baustoff Beispiel;AT00;-80,00;EUR;;Einkauf
05.03.2027;Karl Beispiel;AT00;50,00;EUR;RE 2027 0013;danke`;

const WITHOUT_HEAD = `03.03.2027;"Gutschrift Maria Muster 2027-0012 Photovoltaik";03.03.2027;1.200,00;EUR
04.03.2027;"Lastschrift Baustoff Beispiel";04.03.2027;-80,00;EUR`;

describe("readBankDay and readBankAmount", () => {
  it("reads what banks write", () => {
    expect(
      [
        "03.02.2027",
        "3.2.27",
        "2027-02-03",
        "2027-02-03T10:00",
        "03/02/2027",
      ].map(readBankDay)
    ).toEqual(Array(5).fill("2027-02-03"));
    expect([readBankDay("31.02.2027"), readBankDay("Datum")]).toEqual([
      null,
      null,
    ]);
    expect(
      [
        "1.234,56",
        "+1.234,56 EUR",
        "1234.56",
        "1,234.56",
        "-12,30",
        "12,30-",
        "80",
        "1.200",
        "EUR",
        "12,345,6",
      ].map(readBankAmount)
    ).toEqual([
      1_234_56,
      1_234_56,
      1_234_56,
      1_234_56,
      -12_30,
      -12_30,
      80_00,
      1_200_00,
      null,
      null,
    ]);
  });
});

describe("the columns", () => {
  it("are found by their names", () => {
    expect(suggestBankMapping(tableOf(WITH_HEAD))).toEqual({
      day: "Buchungsdatum",
      amount: "Betrag",
      purpose: "Verwendungszweck",
      payer: "Partnername",
      reference: "Zahlungsreferenz",
    });
  });

  it("are found by what stands in them", () => {
    expect(suggestBankMapping(tableOf(WITHOUT_HEAD))).toEqual({
      day: "Spalte A",
      amount: "Spalte D",
      purpose: "Spalte B",
    });
  });
});

describe("parseBankStatement", () => {
  it("takes only money that came in", () => {
    const rows = rowsOf(WITH_HEAD);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      row: 2,
      day: "2027-03-03",
      cents: 1_200_00,
      payer: "Maria Muster",
      purpose: "Rechnung 2027-0012",
    });
    expect(rows[1].purpose).toBe("danke · RE 2027 0013");
  });

  it("keeps two equal bookings of one day apart", () => {
    const line = "03.03.2027;Maria Muster;AT00;10,00;EUR;;Rate";
    const [head] = WITH_HEAD.split("\n");
    const [first, second] = rowsOf([head, line, line].join("\n"));
    expect(first.key).not.toBe(second.key);
    // And the same in the next file.
    expect(rowsOf([head, line, line].join("\n"))[1].key).toBe(second.key);
  });

  it("says what is missing", () => {
    expect(parseBankStatement({ kind: "file", content: WITH_HEAD })).toEqual({
      error: "Bitte wählen, wo Tag und Betrag stehen.",
    });
    expect(
      parseBankStatement({
        kind: "file",
        content: WITH_HEAD,
        mapping: { day: "Betrag", amount: "Partnername" },
      })
    ).toHaveProperty("error");
    expect(parseBankStatement({ kind: "nope" })).toHaveProperty("error");
  });
});

describe("namesInvoice", () => {
  it("finds the number, however it is written", () => {
    for (const text of [
      "RE-2027-0012",
      "Rechnung 20270012",
      "re 2027/0012 03.02.2027",
      "RE-2027-00 12",
    ]) {
      expect(namesInvoice(text, "RE-2027-0012"), text).toBe(true);
    }
  });
  it("does not find it inside another one", () => {
    for (const text of ["RE-2027-00123", "1202700121", "2027", ""]) {
      expect(namesInvoice(text, "RE-2027-0012"), text).toBe(false);
    }
  });
});

describe("suggestInvoices", () => {
  const invoice = (
    id: string,
    number: string,
    openCents: number,
    customer = "Eva Beispiel"
  ): OpenInvoice => ({
    invoiceId: id,
    submitId: id,
    number,
    openCents,
    customer,
  });
  const row = (number: number, cents: number, purpose = "", payer = "") => ({
    row: number,
    day: "2027-03-03",
    cents,
    purpose,
    payer,
    key: String(number),
  });
  const matches = (
    rows: BankRow[],
    invoices: OpenInvoice[],
    known?: string[]
  ) =>
    suggestInvoices(rows, invoices, new Set(known)).map(({ match }) =>
      match ? `${match.invoiceId} ${match.kind}` : null
    );

  it("takes the safest reason first", () => {
    const invoices = [
      invoice("a", "2027-0001", 100_00),
      invoice("b", "2027-0002", 200_00),
      invoice("c", "2027-0003", 300_00, "Familie Maria Muster"),
      invoice("d", "2027-0004", 400_00),
    ];
    expect(
      matches(
        [
          row(1, 100_00, "2027-0001"),
          row(2, 50_00, "Teil von 2027-0002"),
          row(3, 300_00, "Dach", "MUSTER MARIA"),
          row(4, 400_00),
          row(5, 999_00, "Miete"),
        ],
        invoices
      )
    ).toEqual(["a sure", "b number", "c name", "d amount", null]);
  });

  it("does not choose between two that fit equally well", () => {
    expect(
      matches(
        [row(1, 100_00)],
        [invoice("a", "2027-0001", 100_00), invoice("b", "2027-0002", 100_00)]
      )
    ).toEqual([null]);
  });

  it("does not use an invoice twice, and adds up parts", () => {
    const invoices = [invoice("a", "2027-0001", 100_00)];
    expect(
      matches([row(1, 100_00, "2027-0001"), row(2, 100_00)], invoices)
    ).toEqual(["a sure", null]);
    expect(
      matches([row(1, 60_00, "2027-0001"), row(2, 40_00)], invoices)
    ).toEqual(["a number", "a amount"]);
  });

  it("leaves out what is entered already", () => {
    const [known, fresh] = suggestInvoices(
      [row(1, 100_00, "2027-0001"), row(2, 100_00, "2027-0001")],
      [invoice("a", "2027-0001", 100_00)],
      new Set(["1"])
    );
    expect(known).toMatchObject({ isKnown: true, match: null });
    expect(fresh).toMatchObject({ isKnown: false, match: { kind: "sure" } });
    // The page never sees the key.
    expect(known).not.toHaveProperty("key");
  });
});

describe("parseChoices", () => {
  it("wants each line once", () => {
    expect(parseChoices([{ row: 2, invoiceId: "a" }])).toEqual(
      new Map([[2, "a"]])
    );
    expect(parseChoices([])).toHaveProperty("error");
    expect(
      parseChoices([
        { row: 2, invoiceId: "a" },
        { row: 2, invoiceId: "b" },
      ])
    ).toHaveProperty("error");
  });
});
