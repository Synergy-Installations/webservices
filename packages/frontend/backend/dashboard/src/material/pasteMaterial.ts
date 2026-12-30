/**
 * Material pasted from Excel or Google Sheets: finds out which column is
 * which and reads the lines — pure. Nothing is guessed: a line without a
 * quantity is named, not filled in.
 */
import { MATERIAL_LIMITS } from "./billOfMaterials";
import { Unit } from "./groups";

export interface PastedLine {
  name: string;
  quantity: number;
  unit: Unit;
  dealer: string;
  note: string;
}

export interface PasteResult {
  lines: PastedLine[];
  /** What could not be read: the text and why. */
  problems: { text: string; reason: string }[];
}

type Column = "name" | "quantity" | "unit" | "dealer" | "note";

const HEADINGS: Record<Column, RegExp> = {
  name: /^(was|name|artikel|artikelname|material|bezeichnung|beschreibung|produkt|type|typ|komponente)$/,
  quantity: /^(menge|anzahl|stk|stück|stückzahl|qty|quantity)\.?$/,
  unit: /^(einheit|eh|me|unit)\.?$/,
  dealer: /^(händler|haendler|lieferant|bezug|bezugsquelle|von|bei)$/,
  note: /^(notiz|notizen|bemerkung|bemerkungen|anmerkung|hinweis|kommentar)$/,
};

const UNIT_WORDS: Record<string, Unit> = {
  stk: "piece",
  stück: "piece",
  st: "piece",
  pcs: "piece",
  x: "piece",
  m: "metre",
  lfm: "metre",
  meter: "metre",
  km: "km",
  h: "hour",
  std: "hour",
  stunden: "hour",
  kwp: "kwp",
  pauschal: "flat",
  pausch: "flat",
  psch: "flat",
  pa: "flat",
};

const unitOf = (text: string): Unit | null =>
  UNIT_WORDS[text.trim().toLowerCase().replace(/\.$/, "")] ?? null;

/**
 * A quantity as people here write it: „1.200,5“, „1200.5“, „3“; null if it is
 * no number. „1.200“ are 1200 pieces, not 1.2.
 */
export function readAmount(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const compact = value.trim().replace(/\s/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(compact)) {
    return Number(compact.split(".").join("").replace(",", "."));
  }
  return /^\d+([.,]\d+)?$/.test(compact)
    ? Number(compact.replace(",", "."))
    : null;
}

/** „25 m“, „12 Stk.“, „3“ */
function readQuantity(
  text: string
): { quantity: number; unit: Unit | null } | null {
  const match = /^([\d.,\s]*\d)\s*([^\d\s]*)\.?$/.exec(text.trim());
  if (!match) return null;
  const quantity = readAmount(match[1]);
  const unit = match[2] ? unitOf(match[2]) : null;
  if (quantity === null || (match[2] && !unit)) return null;
  return { quantity, unit };
}

/** Splits one line; quotes as Excel writes them around a cell. */
function cellsOf(line: string, separator: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let isQuoted = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (char === '"') {
      if (isQuoted && line[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (isQuoted || !cell.trim()) {
        isQuoted = !isQuoted;
      } else {
        // 3/4" in the middle of a text.
        cell += char;
      }
    } else if (char === separator && !isQuoted) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell.trim());
  return cells;
}

const columnsFromHeading = (
  cells: readonly string[]
): Partial<Record<Column, number>> | null => {
  const found: Partial<Record<Column, number>> = {};
  cells.forEach((cell, index) => {
    const word = cell.toLowerCase().trim();
    (Object.keys(HEADINGS) as Column[]).forEach((column) => {
      if (found[column] === undefined && HEADINGS[column].test(word)) {
        found[column] = index;
      }
    });
  });
  return found.name !== undefined ? found : null;
};

/** Without a heading: numbers are the quantity, the longest text the name. */
function guessColumns(
  rows: readonly string[][]
): Partial<Record<Column, number>> {
  const width = Math.max(...rows.map((row) => row.length));
  const share = (index: number, fits: (cell: string) => boolean) => {
    const cells = rows.map((row) => row[index] ?? "").filter(Boolean);
    return cells.length ? cells.filter(fits).length / cells.length : 0;
  };
  const best = (
    taken: (number | undefined)[],
    score: (index: number) => number
  ): number | undefined => {
    let winner: number | undefined;
    let highest = 0;
    for (let index = 0; index < width; index++) {
      if (taken.includes(index)) continue;
      const points = score(index);
      if (points > highest) {
        highest = points;
        winner = index;
      }
    }
    return winner;
  };
  const quantity = best([], (index) => {
    const points = share(index, (cell) => readQuantity(cell) !== null);
    return points >= 0.5 ? points : 0;
  });
  const unit = best([quantity], (index) => {
    const points = share(index, (cell) => unitOf(cell) !== null);
    return points >= 0.5 ? points : 0;
  });
  const name = best([quantity, unit], (index) =>
    rows.reduce(
      (sum, row) =>
        sum + (/[a-zäöü]/i.test(row[index] ?? "") ? row[index].length : 0),
      0
    )
  );
  return { name, quantity, unit };
}

export function readPastedMaterial(text: string): PasteResult {
  const rawLines = text
    .split(/\r\n|\r|\n/)
    .filter((line) => line.replace(/[\t;"\s]/g, ""));
  if (!rawLines.length) return { lines: [], problems: [] };
  const separator = rawLines.some((line) => line.includes("\t")) ? "\t" : ";";
  const rows = rawLines.map((line) => cellsOf(line, separator));

  // A title above the table may come before the heading.
  const headingAt = rows
    .slice(0, 5)
    .findIndex((row) => columnsFromHeading(row) !== null && row.length > 1);
  const columns =
    headingAt >= 0
      ? (columnsFromHeading(rows[headingAt]) ?? {})
      : guessColumns(rows);
  const body = rows.slice(headingAt + 1);

  const result: PasteResult = { lines: [], problems: [] };
  body.forEach((row) => {
    const cell = (column: Column): string => {
      const index = columns[column];
      return index === undefined ? "" : (row[index] ?? "");
    };
    const shown = row.filter(Boolean).join(" · ");
    let name = cell("name");
    let amount = readQuantity(cell("quantity"));
    if (row.length === 1 || columns.quantity === undefined) {
      // „12 x Modulklemme“ or „25 m Solarkabel“ in one cell.
      const inName = /^([\d.,]*\d)\s*([a-zäöüß]+\.?)?\s+(.+)$/i.exec(name);
      const front = inName && readQuantity(`${inName[1]} ${inName[2] ?? ""}`);
      if (inName && front) {
        amount = front;
        name = inName[3];
      } else if (inName && readAmount(inName[1]) !== null) {
        amount = { quantity: Number(readAmount(inName[1])), unit: null };
        name = [inName[2], inName[3]].filter(Boolean).join(" ");
      }
    }
    const problem = (reason: string) =>
      result.problems.push({ text: shown, reason });
    if (!name) return problem("Name fehlt");
    if (name.length > MATERIAL_LIMITS.name) return problem("Name zu lang");
    if (!amount) return problem("Menge fehlt");
    if (amount.quantity <= 0) return problem("Menge ist 0");
    const typedUnit = cell("unit");
    const unit = typedUnit ? unitOf(typedUnit) : (amount.unit ?? "piece");
    if (!unit) return problem(`Einheit „${typedUnit}“ unbekannt`);
    if (result.lines.length >= MATERIAL_LIMITS.lines) {
      return problem("Zu viele Zeilen");
    }
    result.lines.push({
      name,
      quantity: amount.quantity,
      unit,
      dealer: cell("dealer"),
      note: cell("note"),
    });
  });
  return result;
}
