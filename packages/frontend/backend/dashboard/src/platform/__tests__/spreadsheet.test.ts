import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readTable } from "../../material/priceSource";
import { NOT_READABLE, readSpreadsheet } from "../spreadsheet";

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const workbook = (sheets: string, more = "") =>
  `${HEAD}<workbook xmlns="x" xmlns:r="y">${more}<sheets>${sheets}</sheets></workbook>`;

const file = (parts: Record<string, string>): Uint8Array =>
  zipSync(
    Object.fromEntries(
      Object.entries({
        "[Content_Types].xml": "<Types/>",
        "xl/workbook.xml": workbook(
          '<sheet name="Alt" sheetId="1" state="hidden" r:id="rId1"/><sheet name="Preise" sheetId="2" r:id="rId2"/>'
        ),
        "xl/_rels/workbook.xml.rels": `${HEAD}<Relationships><Relationship Id="rId2" Type="t" Target="worksheets/sheet2.xml"/><Relationship Id="rId1" Type="t" Target="/xl/worksheets/sheet1.xml"/></Relationships>`,
        "xl/worksheets/sheet1.xml":
          '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>versteckt</t></is></c></row></sheetData></worksheet>',
        ...parts,
      }).map(([name, text]) => [name, strToU8(text)])
    )
  );

describe("readSpreadsheet", () => {
  it("reads the first visible sheet like a CSV file", () => {
    const answer = readSpreadsheet(
      file({
        "xl/sharedStrings.xml": `${HEAD}<sst><si><t>Bezeichnung</t></si><si><r><t xml:space="preserve">Kabel </t></r><r><rPr><b/></rPr><t>6 mm²; &quot;rot&quot;</t></r></si><si><t>Preis &amp; mehr</t></si><si/></sst>`,
        "xl/styles.xml": `${HEAD}<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00 &quot;Eur by day&quot;"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="164" fontId="0"/><xf numFmtId="165"/></cellXfs></styleSheet>`,
        "xl/worksheets/sheet2.xml": `${HEAD}<worksheet><sheetData>
          <row r="1" spans="1:4"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="inlineStr"><is><t>Stand</t></is></c></row>
          <row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3" s="1"/><c r="C3" s="2"><f>A1*2</f><v>1234.5600000000001</v></c><c r="D3" s="1"><v>46022</v></c></row>
          <row r="4"><c r="A4" t="str"><v>Klemme</v></c><c r="C4"><v>0.5</v></c><c r="D4" t="b"><v>1</v></c></row>
        </sheetData></worksheet>`,
      })
    );
    expect(answer).toEqual({
      text: [
        "Bezeichnung;;Preis & mehr;Stand",
        "",
        '"Kabel 6 mm²; ""rot""";;1234,56;31.12.2025',
        "Klemme;;0,5;ja",
      ].join("\n"),
    });
    const table = readTable((answer as { text: string }).text);
    expect(table).toMatchObject({
      table: {
        columns: ["Bezeichnung", "Spalte B", "Preis & mehr", "Stand"],
        rows: [
          {
            number: 3,
            cells: ['Kabel 6 mm²; "rot"', "", "1234,56", expect.any(String)],
          },
          { number: 4 },
        ],
      },
    });
  });

  it("copes with prefixes and without relations", () => {
    expect(
      readSpreadsheet(
        zipSync({
          "xl/workbook.xml": strToU8(
            '<x:workbook><x:sheets><x:sheet name="A" sheetId="1" r:id="rId1"/></x:sheets></x:workbook>'
          ),
          "xl/worksheets/sheet1.xml": strToU8(
            '<x:worksheet><x:sheetData><x:row><x:c><x:v>7</x:v></x:c><x:c t="inlineStr"><x:is><x:t>&#8364;</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>'
          ),
        })
      )
    ).toEqual({ text: "7;€" });
  });

  it("says so if there is nothing to read", () => {
    expect(readSpreadsheet(strToU8("PK kein Archiv"))).toEqual({
      error: NOT_READABLE,
    });
    expect(readSpreadsheet(zipSync({ "a.txt": strToU8("a") }))).toEqual({
      error: NOT_READABLE,
    });
    expect(
      readSpreadsheet(
        file({
          "xl/worksheets/sheet1.xml": "<worksheet/>",
          "xl/worksheets/sheet2.xml": "<worksheet><sheetData/></worksheet>",
        })
      )
    ).toEqual({ error: "In der Datei steht nichts." });
  });

  it("does not unpack more than it can hold", () => {
    const huge = zipSync({
      "xl/workbook.xml": strToU8(workbook("")),
      "xl/sharedStrings.xml": new Uint8Array(41_000_000),
    });
    expect(huge.length).toBeLessThan(200_000);
    expect(readSpreadsheet(huge)).toEqual({
      error: "Die Datei ist zu groß. Bitte in Teilen einlesen.",
    });
  });
});
