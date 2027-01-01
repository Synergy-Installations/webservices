import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { unpackFiles } from "../archive";
import { findEntry, findHeadings, kindOf, readFileContent } from "../files";
import { IMPORT_LIMITS } from "../limits";
import { readWordFile } from "../wordFile";
import { workbook } from "./testFiles";

const list = (text: string) => strToU8(text);
const wordFile = (body: string) =>
  zipSync({
    "word/document.xml": strToU8(
      `<?xml version="1.0"?><w:document><w:body>${body}</w:body></w:document>`
    ),
    "word/vbaProject.bin": strToU8("macro"),
  });
const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
const row = (...cells: string[]) =>
  `<w:tr>${cells.map((cell) => `<w:tc><w:tcPr/>${p(cell)}</w:tc>`).join("")}</w:tr>`;

describe("Excel", () => {
  it("liest alle Blätter mit ihren Zeilennummern", () => {
    const { tables, problems } = readFileContent(
      "Kunden.xlsx",
      workbook({
        Wien: [
          ["Name", "Ort"],
          ["Anna Muster", "Wien"],
          [],
          ["Max Beispiel", "Graz"],
        ],
        Leer: [],
        Linz: [
          ["Name", "E-Mail"],
          ["Eva Muster", "eva@example.com"],
        ],
      })
    );
    expect(problems).toEqual([]);
    expect(tables.map(({ name }) => name)).toEqual([
      "Kunden.xlsx · Wien",
      "Kunden.xlsx · Linz",
    ]);
    expect(tables[0].rows).toEqual([
      { number: 2, cells: ["Anna Muster", "Wien"] },
      { number: 4, cells: ["Max Beispiel", "Graz"] },
    ]);
  });

  it("füllt verbundene Zellen nach unten, aber keine leeren Zeilen", () => {
    const { tables } = readFileContent(
      "liste.xlsx",
      workbook(
        {
          A: [
            ["Kunde", "Projekt"],
            ["Huber", "PV Dach"],
            ["", "Wallbox"],
            [],
            ["Maier", "Speicher"],
          ],
        },
        { A: ["A2:A4"] }
      )
    );
    expect(tables[0].rows.map(({ cells }) => cells)).toEqual([
      ["Huber", "PV Dach"],
      ["Huber", "Wallbox"],
      ["Maier", "Speicher"],
    ]);
  });

  it("nimmt von Formeln nur das letzte Ergebnis und lässt Makros zu", () => {
    const { tables } = readFileContent(
      "liste.xlsm",
      workbook({
        A: [
          ["Name", "Summe"],
          ["Anna", { f: "1+1", v: 2 }],
        ],
      })
    );
    expect(tables[0].rows[0].cells).toEqual(["Anna", "2"]);
  });

  it("schafft 20.000 Zeilen", () => {
    const rows = Array.from({ length: 20_000 }, (_, index) => [
      `Kunde ${index}`,
      `k${index}@example.com`,
    ]);
    const { tables, problems } = readFileContent(
      "gross.xlsx",
      workbook({ A: [["Name", "E-Mail"], ...rows] })
    );
    expect(problems).toEqual([]);
    expect(tables[0].rows).toHaveLength(20_000);
  });

  it("sagt bei einem alten Format, was zu tun ist", () => {
    const old = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]);
    const { problems } = readFileContent("alt.xls", old);
    expect(problems[0].reason).toContain(".xlsx");
  });
});

describe("CSV", () => {
  it("erkennt Trennzeichen und alte Windows-Zeichen", () => {
    const bytes = new Uint8Array(
      Array.from("Name;Ort\nJörg Müller;Köflach\n", (letter) =>
        letter.charCodeAt(0)
      )
    );
    expect(readFileContent("a.csv", bytes).tables[0].rows[0].cells).toEqual([
      "Jörg Müller",
      "Köflach",
    ]);
  });

  it("liest „Unicode Text“ aus Excel", () => {
    const text = "\ufeffName\tOrt\nJörg Müller\tKöflach\n";
    const bytes = new Uint8Array(Buffer.from(text, "utf16le"));
    expect(readFileContent("a.txt", bytes).tables[0]).toMatchObject({
      columns: ["Name", "Ort"],
      rows: [{ number: 2, cells: ["Jörg Müller", "Köflach"] }],
    });
  });

  it("überspringt Titel und leere Zeilen, hält gleiche Überschriften auseinander", () => {
    const { tables } = readFileContent(
      "a.csv",
      list(
        "Kundenliste 2026;;\n;;\nName;Telefon;Telefon\nAnna;0660 1111111;01 222222\n;;\nMax;;\n"
      )
    );
    expect(tables[0].columns).toEqual(["Name", "Telefon", "Telefon (C)"]);
    expect(tables[0].rows.map(({ number }) => number)).toEqual([4, 6]);
  });

  it("nimmt auch eine Liste mit nur einer Spalte", () => {
    const { tables } = readFileContent(
      "a.csv",
      list("Aufgabe\nDach messen\nPlan zeichnen")
    );
    expect(tables[0].columns).toEqual(["Aufgabe"]);
    expect(tables[0].rows).toHaveLength(2);
  });
});

describe("Überschriften", () => {
  it("findet sie unter einem Titel", () => {
    expect(
      findHeadings([
        ["Stand 12.12.2026"],
        ["Name", "Ort", "PLZ"],
        ["Anna", "Wien", "1010"],
      ])
    ).toBe(1);
  });
  it("erfindet keine, wo gleich Werte stehen", () => {
    expect(
      findHeadings([
        ["Anna Muster", "anna@example.com"],
        ["Max", "max@example.com"],
      ])
    ).toBe(-1);
  });
});

describe("Word", () => {
  it("macht aus einer Tabelle Zeilen", () => {
    const { tables, readings } = readFileContent(
      "liste.docx",
      wordFile(
        `${p("Unsere Kunden")}<w:tbl>${row("Name", "Ort")}${row("Anna &amp; Co", "Wien")}</w:tbl>`
      )
    );
    expect(readings).toEqual([]);
    expect(tables[0].rows[0].cells).toEqual(["Anna & Co", "Wien"]);
  });
  it("gibt reinen Text zum Lesen", () => {
    const bytes = wordFile(
      `${p("Anna Muster, Wien")}${p("Max Beispiel, Graz")}`
    );
    expect(readWordFile(bytes, 1_000_000)).toEqual({
      parts: [{ text: "Anna Muster, Wien\nMax Beispiel, Graz" }],
    });
    expect(readFileContent("liste.docx", bytes).readings[0].type).toBe("text");
  });
  it("lässt Gelöschtes weg", () => {
    const bytes = wordFile(
      "<w:p><w:r><w:t>bleibt</w:t></w:r><w:del><w:r><w:delText>weg</w:delText></w:r></w:del></w:p>"
    );
    expect(readWordFile(bytes, 1_000_000)).toEqual({
      parts: [{ text: "bleibt" }],
    });
  });
});

describe("ZIP", () => {
  const limits = { files: 3, unpacked: 5_000_000 };
  it("liest mehrere Dateien und lässt Beiwerk weg", () => {
    const bytes = zipSync({
      "Listen/kunden.csv": list("Name;Ort\nAnna;Wien"),
      "__MACOSX/Listen/._kunden.csv": list("x"),
      ".DS_Store": list("x"),
      "plan.pdf": list("%PDF-1.4 /Type /Page /Type /Page"),
      "virus.exe": list("MZ"),
    });
    const content = readFileContent("alles.zip", bytes);
    expect(content.tables.map(({ name }) => name)).toEqual(["kunden.csv"]);
    expect(content.readings).toMatchObject([{ name: "plan.pdf", pages: 2 }]);
    expect(content.problems.map(({ name }) => name)).toEqual(["virus.exe"]);
    expect(
      findEntry("alles.zip", bytes, "plan.pdf")?.byteLength
    ).toBeGreaterThan(5);
    expect(findEntry("alles.zip", bytes, "../plan.pdf")).toBeNull();
  });
  it("öffnet nichts, was aus dem Ordner führt, und kein ZIP im ZIP", () => {
    const read = unpackFiles(
      zipSync({
        "../../etc/passwd.csv": list("a;b"),
        "/absolut.csv": list("a;b"),
        "C:\\weg.csv": list("a;b"),
        "innen.zip": zipSync({ "a.csv": list("a;b") }),
        "gut.csv": list("a;b"),
      }),
      limits
    );
    expect("files" in read && read.files.map(({ name }) => name)).toEqual([
      "gut.csv",
    ]);
    expect("files" in read && read.skipped).toHaveLength(4);
  });
  it("lehnt eine ZIP-Bombe ab, ohne sie auszupacken", () => {
    const bomb = zipSync({ "a.csv": new Uint8Array(4_000_000) });
    expect(bomb.byteLength).toBeLessThan(10_000);
    expect(unpackFiles(bomb, limits)).toMatchObject({
      error: expect.stringContaining("zu groß"),
    });
    expect(
      unpackFiles(
        zipSync({ a: list("1"), b: list("2"), c: list("3"), d: list("4") }),
        limits
      )
    ).toMatchObject({ error: expect.stringContaining("mehr als 3") });
  });
  it("sagt es, wenn es keines ist", () => {
    expect(
      unpackFiles(new Uint8Array([0x50, 0x4b, 1, 2]), limits)
    ).toHaveProperty("error");
  });
});

describe("Art der Datei", () => {
  it("richtet sich nach dem Inhalt", () => {
    expect(kindOf("bild.csv", new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      "image/jpeg"
    );
    expect(kindOf("foto.heic", new Uint8Array([0, 0, 0, 0]))).toBe("heic");
    expect(kindOf("programm.exe", list("MZ"))).toBeNull();
  });
  it("hat Grenzen für Claude", () => {
    const big = new Uint8Array(IMPORT_LIMITS.scanBytes + 1);
    big.set([0x25, 0x50, 0x44, 0x46]);
    expect(readFileContent("gross.pdf", big).problems).toHaveLength(1);
  });
});
