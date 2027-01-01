/**
 * What stands in a Word file (.docx): its tables as rows and the rest as
 * text. Nothing in it is executed, loaded or followed; pictures, comments and
 * deleted passages stay out. Pure, server only because of the size.
 */
import { strFromU8, unzipSync } from "fflate";
import { decodeXml } from "../platform/spreadsheet";

export interface WordTable {
  rows: string[][];
}
export type WordPart = { text: string } | WordTable;

export const WORD_NOT_READABLE =
  "Diese Datei lässt sich nicht lesen. Bitte in Word mit „Speichern unter“ als „Word-Dokument (.docx)“ speichern.";

const DOCUMENT = "word/document.xml";

/** Opening, closing and empty tags that matter, and the text between tags. */
const TOKENS =
  /<(\/?)(?:\w+:)?(tbl|tr|tc|p|t|tab|br|cr)(?=[\s/>])[^>]*?(\/?)>|<[^>]+>|[^<]+/g;

interface OpenTable {
  rows: string[][];
  cell: string[] | null;
}

/** The parts of the document in their order, or a sentence. */
export function readWordFile(
  bytes: Uint8Array,
  maxUnpacked: number
): { parts: WordPart[] } | { error: string } {
  let xml: string;
  try {
    const files = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        if (name.toLowerCase() !== DOCUMENT) return false;
        if (originalSize > maxUnpacked) throw new Error("TOO_LARGE");
        return true;
      },
    });
    const [content] = Object.values(files);
    if (!content) return { error: WORD_NOT_READABLE };
    xml = strFromU8(content);
  } catch (error) {
    return {
      error:
        (error as Error).message === "TOO_LARGE"
          ? "Die Datei ist zu groß. Bitte in Teilen einlesen."
          : WORD_NOT_READABLE,
    };
  }

  const parts: WordPart[] = [];
  const open: OpenTable[] = [];
  let lines: string[] = [];
  let line = "";
  let inText = false;

  /** A table in a cell of another one is text of that cell. */
  const write = (text: string) => {
    const cell = open.at(-1)?.cell;
    if (cell) cell.push(text);
    else line += text;
  };
  const endText = () => {
    if (line.trim()) lines.push(line.trim());
    line = "";
  };
  const endBlock = () => {
    endText();
    if (lines.length) parts.push({ text: lines.join("\n") });
    lines = [];
  };
  const cellText = (pieces: readonly string[]) =>
    pieces
      .join("")
      .replace(/[ \t]+/g, " ")
      .replace(/\s*\n\s*/g, "\n")
      .trim();

  for (const [token, closing, name, empty] of Array.from(
    xml.matchAll(TOKENS)
  )) {
    if (!name) {
      if (inText && !token.startsWith("<")) write(decodeXml(token));
      continue;
    }
    const isEnd = closing === "/";
    const table = open.at(-1);
    if (name === "t") inText = !isEnd && empty !== "/";
    else if (name === "tab") write("\t");
    else if (name === "br" || name === "cr") write("\n");
    else if (name === "p") {
      if (!isEnd) continue;
      if (table?.cell) table.cell.push("\n");
      else endText();
    } else if (name === "tbl") {
      if (!isEnd) {
        if (!open.length) endBlock();
        open.push({ rows: [], cell: null });
        continue;
      }
      const done = open.pop();
      if (!done) continue;
      const outer = open.at(-1);
      if (outer?.cell) {
        outer.cell.push(
          `${done.rows.map((row) => row.join(" ")).join("\n")}\n`
        );
      } else if (done.rows.length) parts.push({ rows: done.rows });
    } else if (name === "tr") {
      if (!isEnd && empty !== "/") table?.rows.push([]);
    } else if (name === "tc" && table) {
      if (!isEnd) table.cell = [];
      else {
        table.rows.at(-1)?.push(cellText(table.cell ?? []));
        table.cell = null;
      }
    }
  }
  endBlock();
  return parts.length ? { parts } : { error: "In der Datei steht kein Text." };
}

export const isWordTable = (part: WordPart): part is WordTable =>
  "rows" in part;
