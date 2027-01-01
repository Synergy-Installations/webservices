/**
 * Excel, CSV and Word as text Claude can read in a conversation: a few rows,
 * without phone numbers, e-mail addresses, IBAN and UID. Always the same for
 * the same file. Server only, because of the unpacking.
 */
import { material } from "../ai/material";
import { withoutContactData } from "../assistant/redact";
import { type FoundTable, kindOf, readFileContent, textOfWord } from "./files";
import { IMPORT_LIMITS } from "./limits";
import { mapColumns } from "./mapping";
import { IMPORT_FIELDS } from "./targets";
import { readWordFile } from "./wordFile";

/** More would cost a lot with every further question. */
export const LIST_TEXT = { chars: 20_000, rows: 100 } as const;

/** Is it one of these, by what is in it? */
export const isListFile = (name: string, bytes: Uint8Array): boolean =>
  ["sheet", "list", "word"].includes(kindOf(name, bytes) ?? "");

const line = (cells: readonly string[]): string => cells.join(" | ");

/**
 * Whole columns of numbers and addresses stay away by their heading: „1234567“
 * on its own does not look like a phone number.
 */
function shownCells({ columns, rows }: FoundTable): string[][] {
  const samples = columns.map((_, index) =>
    rows
      .slice(0, 20)
      .map(({ cells }) => cells[index])
      .filter(Boolean)
  );
  const hidden = mapColumns({ columns, samples }, ["contact"]).mapping.map(
    (field) => {
      const kind = field && IMPORT_FIELDS[field].kind;
      return kind === "email"
        ? "[E-Mail]"
        : kind === "phone"
          ? "[Telefon]"
          : null;
    }
  );
  return rows
    .slice(0, LIST_TEXT.rows)
    .map(({ cells }) =>
      cells.map((cell, index) => (cell && hidden[index]) || cell)
    );
}

export function listText(
  name: string,
  bytes: Uint8Array
): { text: string } | { problem: string } {
  const kind = kindOf(name, bytes);
  let full: string;
  let rest = 0;
  if (kind === "word") {
    const read = readWordFile(bytes, IMPORT_LIMITS.unpacked);
    if ("error" in read) return { problem: read.error };
    full = textOfWord(read.parts);
  } else {
    const { tables, problems } = readFileContent(name, bytes);
    if (!tables.length) {
      return {
        problem: problems[0]?.reason ?? "Die Datei lässt sich nicht öffnen.",
      };
    }
    full = tables
      .map((table) => {
        const shown = shownCells(table);
        rest += table.rows.length - shown.length;
        return [
          `${table.name}, ${table.rows.length} Zeilen`,
          line(table.columns),
          ...shown.map(line),
        ].join("\n");
      })
      .join("\n\n");
  }
  if (!full.trim()) return { problem: "In der Datei steht nichts." };
  // First the numbers, then the cut: half a number would stay otherwise.
  const safe = withoutContactData(full);
  const isCut = rest > 0 || safe.length > LIST_TEXT.chars;
  return {
    text: [
      `Inhalt der Datei „${withoutContactData(name).slice(0, 200)}“:`,
      material(safe.slice(0, LIST_TEXT.chars)),
      ...(isCut
        ? [
            "Hier ist gekürzt: Du siehst nur den Anfang. Zähl und rechne nicht damit.",
          ]
        : []),
    ].join("\n"),
  };
}
