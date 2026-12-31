/**
 * Where prices of a dealer come from. Today: a file or cells copied from
 * Excel. A dealer with an interface of its own gets another `PriceSource`
 * here; everything after it (priceImport.ts, the page) stays the same.
 *
 * A source only gives a table. What the columns mean is decided later, so
 * nothing here knows about articles. Pure.
 */

export interface PriceTable {
  /** Names of the columns; „Spalte A“ if the table has no head. */
  columns: string[];
  rows: { /** As in the file, from 1. */ number: number; cells: string[] }[];
}

export type PriceTableResult = { table: PriceTable } | { error: string };

export interface PriceSource {
  label: string;
  /** Reads what the page sent. */
  read: (content: string) => PriceTableResult;
}

export const TABLE_LIMITS = {
  /** Characters; the server refuses more. */
  content: 2_000_000,
  rows: 5_000,
  columns: 60,
} as const;

const DELIMITERS = [";", "\t", ",", "|"] as const;

/** Splits into cells; text in quotes may hold the delimiter and new lines. */
export function splitCells(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = "";
  };
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') {
        cell += '"';
        index++;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (char === delimiter) {
      endCell();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      endCell();
      rows.push(row);
      row = [];
    } else {
      cell += char;
    }
  }
  if (cell || row.length) {
    endCell();
    rows.push(row);
  }
  return rows;
}

/**
 * The delimiter that splits most rows into the same number of cells. A comma
 * is only taken if nothing else splits: it is also the decimal comma.
 */
export function detectDelimiter(text: string): string {
  const sample = text.slice(0, 20_000);
  let best = { delimiter: ";", score: 0 };
  for (const delimiter of DELIMITERS) {
    const counts = splitCells(sample, delimiter)
      .slice(0, 50)
      .map((cells) => cells.length)
      .filter((count) => count > 1);
    const frequency = new Map<number, number>();
    for (const count of counts) {
      frequency.set(count, (frequency.get(count) ?? 0) + 1);
    }
    const score = Math.max(0, ...Array.from(frequency.values()));
    if (score > best.score) best = { delimiter, score };
  }
  return best.delimiter;
}

const columnLetter = (index: number): string =>
  (index >= 26 ? columnLetter(Math.floor(index / 26) - 1) : "") +
  String.fromCharCode(65 + (index % 26));

const looksLikeNumber = (cell: string) =>
  /^[€\s]*-?\d[\d.,\s]*[€\s]*$/.test(cell);

/**
 * The head is the first row in which at least two cells are filled and none
 * is a number, as long as rows follow. What stands above it (name of the
 * dealer, date) is skipped.
 */
function findHead(rows: string[][]): number {
  for (let index = 0; index < Math.min(rows.length - 1, 15); index++) {
    const filled = rows[index].filter(Boolean);
    if (filled.some(looksLikeNumber)) return -1;
    if (filled.length >= 2) return index;
  }
  return -1;
}

export function readTable(
  content: string,
  delimiter: string = detectDelimiter(content)
): PriceTableResult {
  const text = content.replace(/^\uFEFF/, "").replace(/\u00a0/g, " ");
  if (!text.trim()) return { error: "Da steht noch nichts." };
  if (text.length > TABLE_LIMITS.content) {
    return { error: "Die Liste ist zu lang. Bitte in Teilen einlesen." };
  }
  // Excel writes this line for itself.
  const rows = splitCells(text.replace(/^sep=.\r?\n/i, ""), delimiter);
  const width = Math.max(0, ...rows.map((cells) => cells.length));
  if (width < 2) {
    return {
      error:
        "In der Liste sind keine Spalten zu erkennen. Bitte die Datei als CSV speichern oder die Zellen aus Excel kopieren.",
    };
  }
  if (width > TABLE_LIMITS.columns) {
    return { error: "Die Liste hat zu viele Spalten." };
  }
  const head = findHead(rows);
  const names = head >= 0 ? rows[head] : [];
  const seen = new Set<string>();
  const columns = Array.from({ length: width }, (_, index) => {
    const base = names[index] || `Spalte ${columnLetter(index)}`;
    // Two columns with one name must stay apart.
    const name = seen.has(base) ? `${base} (${columnLetter(index)})` : base;
    seen.add(name);
    return name;
  });
  const body = rows
    .map((cells, index) => ({ number: index + 1, cells }))
    .slice(head + 1)
    .filter(({ cells }) => cells.some(Boolean));
  if (!body.length) return { error: "In der Liste sind keine Zeilen." };
  if (body.length > TABLE_LIMITS.rows) {
    return {
      error: `Es sind höchstens ${TABLE_LIMITS.rows} Zeilen auf einmal möglich.`,
    };
  }
  return { table: { columns, rows: body } };
}

export const PRICE_SOURCES = {
  file: {
    label: "Datei (Excel oder CSV)",
    read: (content) => readTable(content),
  },
  // Excel copies cells with tabs in between.
  paste: {
    label: "Aus Excel einfügen",
    read: (content) =>
      readTable(content, content.includes("\t") ? "\t" : undefined),
  },
} satisfies Record<string, PriceSource>;
export type PriceSourceKey = keyof typeof PRICE_SOURCES;

/**
 * The text of a file. Excel on Windows still writes the old encoding, in
 * which „ä“ is no valid UTF-8.
 */
export function decodeFile(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
