/**
 * Reads an Excel file (.xlsx): its first sheet as the text of a CSV file, so
 * everything that reads a list keeps working (material/priceSource.ts), or
 * all sheets with their rows (`readSheets`, for dataImport). Runs in the
 * browser; import it only when a file is opened, because of the unpacking.
 *
 * Only what stands in the cells: formulas give their last result, nothing in
 * the file is executed or loaded. Macros are never even unpacked.
 */
import { strFromU8, unzipSync } from "fflate";
import { TABLE_LIMITS } from "../material/priceSource";

/** A small file can unpack to a huge one. */
const MAX_UNPACKED = 40_000_000;

export const isSpreadsheet = (filename: string): boolean =>
  /\.xlsx$/i.test(filename);

export const NOT_READABLE =
  "Diese Datei lässt sich nicht lesen. Bitte in Excel mit „Speichern unter“ als „Excel-Arbeitsmappe (.xlsx)“ oder als CSV speichern.";

type Sheet = { text: string } | { error: string };

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** „&amp;“ → „&“ */
export const decodeXml = (xml: string): string =>
  xml.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
    if (!name.startsWith("#")) return ENTITIES[name] ?? whole;
    const code = /^#x/i.test(name)
      ? parseInt(name.slice(2), 16)
      : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

const attribute = (tag: string, name: string): string | null => {
  const found = new RegExp(`(?:^|\\s)(?:\\w+:)?${name}\\s*=\\s*"([^"]*)"`).exec(
    tag
  );
  return found ? decodeXml(found[1]) : null;
};

/** Every `<name …>…</name>` with its attributes; also under a prefix. */
function elements(
  xml: string,
  name: string
): { head: string; inner: string }[] {
  const pattern = new RegExp(
    `<(?:\\w+:)?${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`,
    "g"
  );
  return Array.from(xml.matchAll(pattern), ([, head = "", inner = ""]) => ({
    head,
    inner,
  }));
}

/** The text of a cell or shared string; not how it is pronounced. */
const textIn = (xml: string): string =>
  elements(xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, ""), "t")
    .map(({ inner }) => decodeXml(inner))
    .join("");

/** „BC12“ → 54 */
function columnOf(reference: string | null): number | null {
  const letters = /^([A-Z]{1,3})\d+$/i.exec(reference ?? "")?.[1];
  return letters
    ? Array.from(letters.toUpperCase()).reduce(
        (sum, letter) => sum * 26 + letter.charCodeAt(0) - 64,
        0
      ) - 1
    : null;
}

/** Which looks of a cell show its number as a day. */
function dateStyles(xml: string): Set<number> {
  const own = new Map(
    elements(xml, "numFmt").map(({ head }) => [
      Number(attribute(head, "numFmtId")),
      attribute(head, "formatCode") ?? "",
    ])
  );
  const isDate = (id: number): boolean => {
    if ((id >= 14 && id <= 17) || id === 22) return true;
    const code = (own.get(id) ?? "").replace(/"[^"]*"|\\.|\[[^\]]*\]/g, "");
    return /[dy]/i.test(code);
  };
  const looks = elements(xml, "cellXfs")[0]?.inner ?? "";
  return new Set(
    elements(looks, "xf").flatMap(({ head }, index) =>
      isDate(Number(attribute(head, "numFmtId"))) ? [index] : []
    )
  );
}

const DAY_MS = 86_400_000;

/** Excel counts days, from 1900 (with a leap day too much) or from 1904. */
function dayOf(serial: number, from1904: boolean): string {
  const start = from1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const [year, month, day] = new Date(start + Math.floor(serial) * DAY_MS)
    .toISOString()
    .slice(0, 10)
    .split("-");
  return `${day}.${month}.${year}`;
}

/** Without the crumbs of a calculator, with a decimal comma. */
const numberText = (value: number): string => {
  const [digits, exponent] = String(Number(value.toPrecision(15))).split("e");
  return exponent
    ? value.toLocaleString("de-AT", {
        useGrouping: false,
        maximumFractionDigits: 10,
      })
    : digits.replace(".", ",");
};

const quoted = (text: string): string =>
  /[";\n\r\t]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;

/** An opened file: its visible sheets, and how to read a cell of them. */
interface Workbook {
  sheets: { name: string; xml: string }[];
  cellText: (cell: { head: string; inner: string }) => string;
}

function openWorkbook(
  bytes: Uint8Array,
  maxUnpacked: number
): Workbook | { error: string } {
  let files: Record<string, string>;
  try {
    let size = 0;
    const unpacked = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        const wanted =
          /^xl\/(workbook\.xml|sharedStrings\.xml|styles\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/i.test(
            name
          );
        if (wanted) size += originalSize;
        if (size > maxUnpacked) throw new Error("TOO_LARGE");
        return wanted;
      },
    });
    files = Object.fromEntries(
      Object.entries(unpacked).map(([name, content]) => [
        name.toLowerCase(),
        strFromU8(content),
      ])
    );
  } catch (error) {
    return {
      error:
        (error as Error).message === "TOO_LARGE"
          ? "Die Datei ist zu groß. Bitte in Teilen einlesen."
          : NOT_READABLE,
    };
  }

  const workbook = files["xl/workbook.xml"];
  if (!workbook) return { error: NOT_READABLE };
  const targets = new Map(
    elements(files["xl/_rels/workbook.xml.rels"] ?? "", "Relationship").map(
      ({ head }) => [
        attribute(head, "Id"),
        (attribute(head, "Target") ?? "")
          .replace(/^\/?(xl\/)?/i, "xl/")
          .toLowerCase(),
      ]
    )
  );
  const sheets = elements(workbook, "sheet")
    .filter(({ head }) => (attribute(head, "state") ?? "visible") === "visible")
    .flatMap(({ head }) => {
      const path = targets.get(attribute(head, "id")) ?? "";
      return files[path]
        ? [{ name: attribute(head, "name") ?? "", xml: files[path] }]
        : [];
    });
  const shared = elements(files["xl/sharedstrings.xml"] ?? "", "si").map(
    ({ inner }) => textIn(inner)
  );
  const dates = dateStyles(files["xl/styles.xml"] ?? "");
  const from1904 = /date1904\s*=\s*"(1|true)"/i.test(workbook);

  const cellText = ({ head, inner }: { head: string; inner: string }) => {
    const type = attribute(head, "t") ?? "n";
    if (type === "inlineStr") return textIn(inner);
    const value = decodeXml(elements(inner, "v")[0]?.inner ?? "");
    if (type === "s") return shared[Number(value)] ?? "";
    if (type === "b") return value === "1" ? "ja" : "nein";
    if (type === "e") return "";
    if (type === "str" || value === "") return value;
    if (type === "d") {
      const [year, month, day] = value.slice(0, 10).split("-");
      return `${day}.${month}.${year}`;
    }
    const number = Number(value);
    if (!Number.isFinite(number)) return value;
    return dates.has(Number(attribute(head, "s") ?? 0))
      ? dayOf(number, from1904)
      : numberText(number);
  };
  return {
    sheets: sheets.length
      ? sheets
      : Object.entries(files)
          .filter(([name]) => name.startsWith("xl/worksheets/"))
          .map(([, xml]) => ({ name: "", xml })),
    cellText,
  };
}

const MAX_COLUMNS = 200;

/** The bytes of an .xlsx file as CSV text, or a sentence. */
export function readSpreadsheet(bytes: Uint8Array): Sheet {
  const opened = openWorkbook(bytes, MAX_UNPACKED);
  if ("error" in opened) return opened;
  for (const { xml } of opened.sheets) {
    const rows: string[] = [];
    let isFilled = false;
    let next = 0;
    for (const { head, inner } of elements(xml, "row")) {
      const at = Number(attribute(head, "r") ?? next + 1) - 1;
      // Empty rows are left out of the file; the numbers have to stay right.
      while (next < at && rows.length <= TABLE_LIMITS.rows * 2) {
        rows.push("");
        next++;
      }
      if (rows.length > TABLE_LIMITS.rows * 2) {
        return { error: "Die Liste ist zu lang. Bitte in Teilen einlesen." };
      }
      const cells = cellsIn(inner, opened.cellText);
      if (!cells) return { error: TOO_WIDE };
      isFilled ||= cells.some(Boolean);
      rows.push(cells.map(quoted).join(";"));
      next++;
    }
    if (isFilled) return { text: rows.join("\n") };
  }
  return { error: "In der Datei steht nichts." };
}

const TOO_WIDE = "Die Liste hat zu viele Spalten.";

/** The cells of a row, without empty ones at the end; null: too many. */
function cellsIn(row: string, cellText: Workbook["cellText"]): string[] | null {
  const cells: string[] = [];
  for (const cell of elements(row, "c")) {
    const column = columnOf(attribute(cell.head, "r")) ?? cells.length;
    const text = cellText(cell).trim();
    if (column >= MAX_COLUMNS) {
      if (text) return null;
      continue;
    }
    while (cells.length < column) cells.push("");
    cells[column] = text;
  }
  while (cells.length && !cells[cells.length - 1]) cells.pop();
  return cells;
}

/** A row that holds something, with its number in the file, from 1. */
export interface SheetRow {
  number: number;
  cells: string[];
}

const MAX_JOINED = 20_000;

export interface NamedSheet {
  name: string;
  rows: SheetRow[];
}

/**
 * Cells joined over several rows say their text for each of them: „Huber“
 * beside three projects is the customer of all three.
 */
function fillJoined(xml: string, rows: readonly SheetRow[]): void {
  const byNumber = new Map(rows.map((row) => [row.number, row]));
  // A file can claim any number of them; no list needs more.
  for (const { head } of elements(xml, "mergeCell").slice(0, MAX_JOINED)) {
    const range = /^([A-Z]{1,3})(\d+):[A-Z]{1,3}(\d+)$/i.exec(
      attribute(head, "ref") ?? ""
    );
    if (!range) continue;
    const column = columnOf(`${range[1]}1`) ?? MAX_COLUMNS;
    const [from, to] = [Number(range[2]), Number(range[3])];
    const text = byNumber.get(from)?.cells[column];
    if (!text || column >= MAX_COLUMNS) continue;
    // Only rows that hold something else as well.
    for (
      let number = from + 1;
      number <= Math.min(to, from + 5_000);
      number++
    ) {
      const row = byNumber.get(number);
      if (!row || row.cells[column]) continue;
      while (row.cells.length < column) row.cells.push("");
      row.cells[column] = text;
    }
  }
}

/** All visible sheets that hold something, or a sentence. */
export function readSheets(
  bytes: Uint8Array,
  limits: { rows: number; sheets: number; unpacked: number }
): { sheets: NamedSheet[] } | { error: string } {
  const opened = openWorkbook(bytes, limits.unpacked);
  if ("error" in opened) return opened;
  const sheets: NamedSheet[] = [];
  let count = 0;
  for (const { name, xml } of opened.sheets.slice(0, limits.sheets)) {
    const rows: SheetRow[] = [];
    let number = 0;
    for (const { head, inner } of elements(xml, "row")) {
      number = Number(attribute(head, "r") ?? number + 1);
      const cells = cellsIn(inner, opened.cellText);
      if (!cells) return { error: TOO_WIDE };
      if (!cells.length) continue;
      if (++count > limits.rows) {
        return { error: "Die Liste ist zu lang. Bitte in Teilen einlesen." };
      }
      rows.push({ number, cells });
    }
    if (!rows.length) continue;
    fillJoined(xml, rows);
    sheets.push({ name, rows });
  }
  return sheets.length ? { sheets } : { error: "In der Datei steht nichts." };
}
