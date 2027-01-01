/**
 * What is in the files of an import: tables with rows, text, or something
 * Claude would have to look at. Server only because of the unpacking; nothing
 * is stored here.
 */
import { readSheets } from "../platform/spreadsheet";
import {
  cellsOfText,
  decodeFile,
  detectDelimiter,
  type PriceTable,
  tableOfRows,
} from "../material/priceSource";
import { unpackFiles } from "./archive";
import { IMPORT_LIMITS } from "./limits";
import { FIELD_KEYS, IMPORT_FIELDS } from "./targets";
import { wordKey } from "./values";
import { isWordTable, readWordFile } from "./wordFile";

export type ScanType =
  | "application/pdf"
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/gif";

/** A table as it stands in a file. */
export interface FoundTable extends PriceTable {
  /** „Kunden.xlsx · Blatt Wien“ */
  name: string;
}

/** Only readable by Claude: a PDF, a picture, or a Word file without tables. */
export interface FoundReading {
  name: string;
  /** Which of the files in a ZIP; its name for everything else. */
  entry: string;
  type: ScanType | "text";
  bytes: number;
  /** Pages of a PDF as far as they can be counted; 1 for a picture. */
  pages: number;
}

export interface FoundContent {
  tables: FoundTable[];
  readings: FoundReading[];
  /** Files nothing can be done with, and why. */
  problems: { name: string; reason: string }[];
}

const startsWith = (bytes: Uint8Array, ...start: number[]): boolean =>
  start.every((byte, index) => bytes[index] === byte);

/** By what is in it; the name only helps with text. */
export function kindOf(
  name: string,
  bytes: Uint8Array
): ScanType | "sheet" | "word" | "zip" | "list" | "oldOffice" | "heic" | null {
  if (startsWith(bytes, 0x25, 0x50, 0x44, 0x46)) return "application/pdf";
  if (startsWith(bytes, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (startsWith(bytes, 0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (startsWith(bytes, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (
    startsWith(bytes, 0x52, 0x49, 0x46, 0x46) &&
    String.fromCharCode(...Array.from(bytes.subarray(8, 12))) === "WEBP"
  ) {
    return "image/webp";
  }
  if (startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0)) return "oldOffice";
  if (startsWith(bytes, 0x50, 0x4b)) {
    if (/\.(xlsx|xlsm|xltx)$/i.test(name)) return "sheet";
    if (/\.(docx|docm|dotx)$/i.test(name)) return "word";
    return "zip";
  }
  if (/\.(heic|heif)$/i.test(name)) return "heic";
  return /\.(csv|txt|tsv|tab)$/i.test(name) ? "list" : null;
}

/** „/Type /Page“ stands once for each page, unless the file packs it away. */
function countPages(bytes: Uint8Array): number {
  const text = Buffer.from(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength
  ).toString("latin1");
  const pages = text.match(/\/Type\s*\/Page(?![a-z])/gi)?.length ?? 0;
  const counted = Array.from(text.matchAll(/\/Count\s+(\d{1,4})/g), (match) =>
    Number(match[1])
  );
  return Math.max(1, pages, ...counted);
}

const isKnownHeading = (cell: string): boolean => {
  const text = cell.toLowerCase().trim();
  if (!text || text.length > 40) return false;
  const folded = wordKey(cell);
  return FIELD_KEYS.some((key) => {
    const { words } = IMPORT_FIELDS[key];
    return !!words && (words.test(text) || words.test(folded));
  });
};

const looksLikeValue = (cell: string): boolean =>
  cell.includes("@") || (/\d{2}/.test(cell) && !/[a-zäöü]{3}/i.test(cell));

/**
 * The row with the headings: the one that knows the most of them, in the
 * first rows. What stands above it (title, date) stays away. Without any
 * known word, the first row in which nothing looks like a value.
 */
export function findHeadings(rows: readonly string[][]): number {
  let best = { index: -1, known: 0 };
  rows.slice(0, 20).forEach((cells, index) => {
    const filled = cells.filter(Boolean);
    const known = filled.filter(isKnownHeading).length;
    if (
      known > best.known &&
      known * 2 >= Math.min(filled.length, 4) &&
      !filled.some(looksLikeValue)
    ) {
      best = { index, known };
    }
  });
  if (best.known >= 2 || (best.known && rows[best.index].length === 1)) {
    return best.index;
  }
  const first = rows
    .slice(0, 5)
    .findIndex((cells) => cells.filter(Boolean).length > 1);
  if (first < 0) return best.known ? best.index : -1;
  return rows[first].filter(Boolean).some(looksLikeValue) ||
    rows.length === first + 1
    ? best.index
    : first;
}

const clean = (cell: string): string =>
  cell
    .replace(/\u00a0/g, " ")
    // What no keyboard types, and nothing but trouble in a database.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufeff]/g, "")
    .trim()
    .slice(0, IMPORT_LIMITS.cell);

function toTable(
  name: string,
  rows: readonly { number: number; cells: string[] }[]
): { table: FoundTable } | { error: string } {
  const tidy = rows
    .map(({ number, cells }) => ({ number, cells: cells.map(clean) }))
    .filter(({ cells }) => cells.some(Boolean));
  if (!tidy.length) return { error: "In der Datei steht nichts." };
  const read = tableOfRows(
    tidy,
    { rows: IMPORT_LIMITS.rows, columns: IMPORT_LIMITS.columns },
    findHeadings
  );
  return "error" in read ? read : { table: { name, ...read.table } };
}

/** Everything one file holds, those in a ZIP one after the other. */
export function readFileContent(
  name: string,
  bytes: Uint8Array,
  isInZip = false
): FoundContent {
  const content: FoundContent = { tables: [], readings: [], problems: [] };
  const problem = (reason: string, file = name) => {
    content.problems.push({ name: file, reason });
    return content;
  };
  const kind = kindOf(name, bytes);
  switch (kind) {
    case "sheet": {
      const read = readSheets(bytes, IMPORT_LIMITS);
      if ("error" in read) return problem(read.error);
      for (const sheet of read.sheets) {
        const label = read.sheets.length > 1 ? `${name} · ${sheet.name}` : name;
        const made = toTable(label, sheet.rows);
        if ("table" in made) content.tables.push(made.table);
        else if (read.sheets.length === 1) return problem(made.error);
      }
      return content.tables.length
        ? content
        : problem("In der Datei sind keine Zeilen.");
    }
    case "list": {
      const text = decodeFile(bytes);
      const rows = cellsOfText(
        text.replace(/^\ufeff/, ""),
        detectDelimiter(text)
      );
      const made = toTable(name, rows);
      if ("error" in made) return problem(made.error);
      content.tables.push(made.table);
      return content;
    }
    case "word": {
      const read = readWordFile(bytes, IMPORT_LIMITS.unpacked);
      if ("error" in read) return problem(read.error);
      const tables = read.parts.filter(isWordTable);
      tables.forEach(({ rows }, index) => {
        const made = toTable(
          tables.length > 1 ? `${name} · Tabelle ${index + 1}` : name,
          rows.map((cells, at) => ({ number: at + 1, cells }))
        );
        // Word uses tables for its layout as well: one row is no list.
        if ("table" in made) content.tables.push(made.table);
      });
      if (content.tables.length) return content;
      content.readings.push({
        name,
        entry: name,
        type: "text",
        bytes: textOfWord(read.parts).length,
        pages: 1,
      });
      return content;
    }
    case "zip": {
      if (isInZip) return problem("Ein ZIP in einem ZIP bleibt zu.");
      const opened = unpackFiles(bytes, IMPORT_LIMITS);
      if ("error" in opened) return problem(opened.error);
      for (const skipped of opened.skipped) {
        problem("Diese Datei im ZIP bleibt zu.", skipped);
      }
      for (const file of opened.files) {
        const inside = readFileContent(file.name, file.bytes, true);
        content.tables.push(...inside.tables);
        content.readings.push(...inside.readings);
        content.problems.push(...inside.problems);
      }
      return content;
    }
    case "oldOffice":
      return problem(
        "Das ist ein altes Word- oder Excel-Format. Bitte in Excel mit „Speichern unter“ als „.xlsx“ oder in Word als „.docx“ speichern."
      );
    case "heic":
      return problem(
        "Dieses Fotoformat (HEIC) lässt sich nicht lesen. Bitte als JPG schicken."
      );
    case null:
      return problem(
        "Lesbar sind Excel (.xlsx), CSV, Word (.docx), PDF, Fotos (JPG, PNG) und ZIP."
      );
    default:
      if (bytes.byteLength > IMPORT_LIMITS.scanBytes) {
        return problem("Die Datei ist zu groß zum Lesen. Bitte aufteilen.");
      }
      content.readings.push({
        name,
        entry: name,
        type: kind,
        bytes: bytes.byteLength,
        pages: kind === "application/pdf" ? countPages(bytes) : 1,
      });
      return content;
  }
}

/** The text of a Word file with its tables, to be read by Claude. */
export const textOfWord = (
  parts: readonly ({ text: string } | { rows: string[][] })[]
): string =>
  parts
    .map((part) =>
      "rows" in part
        ? part.rows.map((cells) => cells.join(" | ")).join("\n")
        : part.text
    )
    .join("\n\n");

/** The bytes of one file again: the file itself, or the one in the ZIP. */
export function findEntry(
  name: string,
  bytes: Uint8Array,
  entry: string
): Uint8Array | null {
  if (kindOf(name, bytes) !== "zip") return name === entry ? bytes : null;
  const opened = unpackFiles(bytes, IMPORT_LIMITS);
  return "error" in opened
    ? null
    : (opened.files.find((file) => file.name === entry)?.bytes ?? null);
}
