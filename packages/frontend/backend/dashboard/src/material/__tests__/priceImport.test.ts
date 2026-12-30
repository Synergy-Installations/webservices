import { describe, expect, it } from "vitest";
import {
  ColumnMapping,
  compareRows,
  countStates,
  detectDecimalMark,
  KnownArticle,
  parsePriceImport,
  readPrice,
  readUnit,
  reuseMapping,
  suggestMapping,
} from "../priceImport";
import {
  decodeFile,
  detectDelimiter,
  PRICE_SOURCES,
  PriceTable,
} from "../priceSource";

const LIST = [
  "Musterhandel GmbH;;;",
  "Preisliste 2027;;;",
  "Artikelnr.;Bezeichnung;Einheit;Nettopreis",
  'M-1;"Modul ""Muster""; 400 W";Stk;"1.100,50 €"',
  "W-1;Wechselrichter 10;Stk;900,00",
  "K-1;Kabel 6 mm²;m;1,20",
  ";;;",
  "S-1;Speicher 5;Stk;auf Anfrage",
].join("\r\n");

const tableOf = (content: string, kind: "file" | "paste" = "file") => {
  const result = PRICE_SOURCES[kind].read(content);
  if ("error" in result) throw new Error(result.error);
  return result.table;
};

const defaults = {
  goodsGroup: "modules",
  group: "material",
  unit: "piece",
} as const;

const article = (
  _id: string,
  number: string,
  name: string,
  cents: number | null
): KnownArticle => ({ _id, number, name, cents, unit: "piece" });

const compare = (
  table: PriceTable,
  articles: KnownArticle[] = [],
  accepted: number[] = [],
  mapping: ColumnMapping = suggestMapping(table.columns)
) => {
  const result = compareRows(table, { mapping, defaults, accepted }, articles);
  if ("error" in result) throw new Error(result.error);
  return result.rows;
};

describe("reading a list", () => {
  it("finds the delimiter, the head and text in quotes", () => {
    const table = tableOf(LIST);
    expect(table.columns).toEqual([
      "Artikelnr.",
      "Bezeichnung",
      "Einheit",
      "Nettopreis",
    ]);
    // The empty row is gone, the numbers are those of the file.
    expect(table.rows.map(({ number }) => number)).toEqual([4, 5, 6, 8]);
    expect(table.rows[0].cells).toEqual([
      "M-1",
      'Modul "Muster"; 400 W',
      "Stk",
      "1.100,50 €",
    ]);
  });

  it("does not take the decimal comma for a delimiter", () => {
    expect(detectDelimiter("A;1,50\nB;2,50\nC;3,50")).toBe(";");
    expect(detectDelimiter("name,price\nA,1.50\nB,2.50")).toBe(",");
    expect(detectDelimiter("A\t1,50\nB\t2,50")).toBe("\t");
  });

  it("reads cells copied from Excel, also without a head", () => {
    const table = tableOf("Modul A\t100,00\nModul B\t120,00", "paste");
    expect(table.columns).toEqual(["Spalte A", "Spalte B"]);
    expect(table.rows).toHaveLength(2);
  });

  it("says what is wrong", () => {
    expect(PRICE_SOURCES.file.read("  ")).toHaveProperty("error");
    expect(PRICE_SOURCES.file.read("one\ntwo")).toHaveProperty("error");
  });

  it("reads the old encoding of Excel", () => {
    const old = new Uint8Array([0x53, 0x74, 0xfc, 0x63, 0x6b]);
    expect(decodeFile(old.buffer)).toBe("Stück");
    expect(
      decodeFile(new TextEncoder().encode("Stück").buffer as ArrayBuffer)
    ).toBe("Stück");
  });
});

describe("the columns", () => {
  it("are guessed from their names", () => {
    expect(suggestMapping(tableOf(LIST).columns)).toEqual({
      number: "Artikelnr.",
      name: "Bezeichnung",
      unit: "Einheit",
      price: "Nettopreis",
    });
    expect(suggestMapping(["Listenpreis", "Artikel", "EK-Preis"])).toEqual({
      number: null,
      name: "Artikel",
      unit: null,
      price: "EK-Preis",
    });
  });

  it("are remembered as long as the list looks the same", () => {
    const remembered = { name: "B", price: "A", number: null, unit: null };
    expect(reuseMapping(["A", "B"], remembered)).toEqual(remembered);
    expect(reuseMapping(["Name", "Preis"], remembered)).toMatchObject({
      name: "Name",
      price: "Preis",
    });
  });
});

describe("reading a price", () => {
  it.each([
    ["1.234,50 €", "comma", 1234_50],
    ["1.234", "comma", 1234_00],
    ["12,5", "comma", 12_50],
    ["EUR 99,--", "comma", 99_00],
    ["1,234.50", "dot", 1234_50],
    ["12.5", "dot", 12_50],
    ["0,2500", "comma", 25],
  ] as const)("%s (%s)", (text, mark, cents) => {
    expect(readPrice(text, mark)).toEqual({ cents });
  });

  it.each(["", "auf Anfrage", "0", "-5,00", "0,185", "12-14"])(
    "refuses „%s“",
    (text) => {
      expect(readPrice(text, "comma")).toHaveProperty("error");
    }
  );

  it("looks at the whole column for the decimal mark", () => {
    expect(detectDecimalMark(["1.234", "99.50"])).toBe("dot");
    expect(detectDecimalMark(["1.234", "99,50"])).toBe("comma");
    expect(detectDecimalMark(["1.234", "2.000"])).toBe("comma");
    expect(detectDecimalMark(["1,234.50"])).toBe("dot");
  });

  it("knows the usual units", () => {
    expect(["Stk.", "lfm", "kWp", "PA", "Palette"].map(readUnit)).toEqual([
      "piece",
      "metre",
      "kwp",
      "flat",
      null,
    ]);
  });
});

describe("what a list would change", () => {
  it("tells new, changed, unchanged and unclear apart", () => {
    const rows = compare(tableOf(LIST), [
      article("1", "m-1", "Alter Name", 1000_00),
      article("2", "W-1", "Wechselrichter 10", 900_00),
    ]);
    expect(rows.map(({ state, cents }) => [state, cents])).toEqual([
      ["changed", 1100_50],
      ["same", 900_00],
      ["new", 1_20],
      ["unclear", null],
    ]);
    expect(rows[0]).toMatchObject({ articleId: "1", beforeCents: 1000_00 });
    expect(rows[2].unit).toBe("metre");
    expect(countStates(rows)).toEqual({
      new: 1,
      changed: 1,
      same: 1,
      unclear: 1,
    });
  });

  it("finds an article without a number by its name", () => {
    const table = tableOf("Name\tPreis\nmodul  a\t110,00", "paste");
    expect(
      compare(table, [article("1", "", "Modul A", 100_00)])[0]
    ).toMatchObject({ state: "changed", articleId: "1" });
    // Two of them: nobody can say which.
    expect(
      compare(table, [
        article("1", "", "Modul A", 100_00),
        article("2", "", "Modul A", 100_00),
      ])[0]
    ).toMatchObject({ state: "unclear", canAccept: false });
  });

  it("does not take another number for the same article", () => {
    const table = tableOf("Nr.\tName\tPreis\nX-2\tModul A\t110,00", "paste");
    expect(
      compare(table, [article("1", "X-1", "Modul A", 100_00)])[0].state
    ).toBe("new");
  });

  it("asks before a price doubles, and believes the office", () => {
    const table = tableOf("Name\tPreis\nModul A\t200,00", "paste");
    const known = [article("1", "", "Modul A", 100_00)];
    expect(compare(table, known)[0]).toMatchObject({
      state: "unclear",
      canAccept: true,
    });
    expect(compare(table, known, [2])[0].state).toBe("changed");
  });

  it("asks when the unit is another one", () => {
    const table = tableOf(
      "Name\tEinheit\tPreis\nKabel\tm\t1,00\nBox\tPalette\t5,00",
      "paste"
    );
    const rows = compare(table, [article("1", "", "Kabel", 1_00)]);
    expect(rows.map(({ state, unit }) => [state, unit])).toEqual([
      ["unclear", "metre"],
      ["unclear", "piece"],
    ]);
  });

  it("never applies the same article twice", () => {
    const table = tableOf(
      "Name\tPreis\nModul A\t100,00\nModul A\t110,00",
      "paste"
    );
    expect(compare(table, [], [2, 3]).map(({ state }) => state)).toEqual([
      "unclear",
      "unclear",
    ]);
  });

  it("refuses a column that is not there", () => {
    expect(
      compareRows(
        tableOf(LIST),
        {
          mapping: {
            name: "Gone",
            price: "Nettopreis",
            number: null,
            unit: null,
          },
          defaults,
          accepted: [],
        },
        []
      )
    ).toHaveProperty("error");
  });
});

describe("parsePriceImport", () => {
  const body = {
    kind: "file",
    content: LIST,
    mapping: { name: "Bezeichnung", price: "Nettopreis" },
    defaults,
    provenance: {
      source: "Preisliste Musterhandel",
      assumed: false,
      asOf: "2027-01-01",
    },
    accepted: [4, "x"],
  };
  it("needs source, date and the two columns", () => {
    expect(parsePriceImport(body, "2027-01-02")).toMatchObject({
      value: { accepted: [4], mapping: { number: null } },
    });
    for (const change of [
      { provenance: null },
      { mapping: { name: "Bezeichnung" } },
      { mapping: { name: "Nettopreis", price: "Nettopreis" } },
      { defaults: { ...defaults, unit: "barrel" } },
      { kind: "fax" },
    ]) {
      expect(
        parsePriceImport({ ...body, ...change }, "2027-01-02")
      ).toHaveProperty("error");
    }
  });
});
