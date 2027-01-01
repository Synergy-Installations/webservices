/**
 * Empty tables to download, one for each kind of list: the headings the
 * import knows, and one line that shows what is meant. The line is left out
 * again when the file comes back. Always German, like every Excel file.
 */
import { strToU8, zipSync } from "fflate";
import {
  type FieldKey,
  fieldsFor,
  IMPORT_FIELDS,
  IMPORT_TARGETS,
  type ImportTarget,
} from "./targets";

/** In the order a person fills them in: who, then what it is about. */
const fieldsOf = (target: ImportTarget): FieldKey[] => {
  const fields = fieldsFor([target]).filter((key) => key !== "contact.name");
  const own = fields.filter((key) => IMPORT_FIELDS[key].target === target);
  return target === "contact"
    ? own
    : [...own, ...fields.filter((key) => !own.includes(key))];
};

export const templateRows = (target: ImportTarget): [string[], string[]] => {
  const fields = fieldsOf(target);
  return [
    fields.map((key) => IMPORT_FIELDS[key].label),
    fields.map((key) => IMPORT_FIELDS[key].example),
  ];
};

const EXAMPLES: Map<string, string> = new Map(
  (Object.keys(IMPORT_TARGETS) as ImportTarget[]).map((target) => {
    const [headings, example] = templateRows(target);
    return [headings.join("\u0000"), example.join("\u0000")];
  })
);
/** The line we put there ourselves, untouched. */
export const isExampleRow = (
  columns: readonly string[],
  cells: readonly string[]
): boolean => {
  const example = EXAMPLES.get(columns.join("\u0000"));
  return (
    example !== undefined &&
    example === columns.map((_, index) => cells[index] ?? "").join("\u0000")
  );
};

const xml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** A, B … Z, AA … */
const column = (index: number): string =>
  (index >= 26 ? column(Math.floor(index / 26) - 1) : "") +
  String.fromCharCode(65 + (index % 26));

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELATIONS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const SHEET = "application/vnd.openxmlformats-officedocument.spreadsheetml";

/**
 * As an Excel file where every cell is text: otherwise Excel takes the zero
 * from „0660 …“ and makes a day out of an article number.
 */
export function templateFile(target: ImportTarget): Uint8Array {
  const [headings, example] = templateRows(target);
  const row = (cells: string[], n: number, style: number) =>
    `<row r="${n}">${cells
      .map(
        (cell, index) =>
          `<c r="${column(index)}${n}" s="${style}" t="inlineStr"><is><t>${xml(cell)}</t></is></c>`
      )
      .join("")}</row>`;
  const files: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${SHEET}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${SHEET}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${SHEET}.styles+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="r1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><sheets><sheet name="${xml(IMPORT_TARGETS[target].name)}" sheetId="1" r:id="r1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="r1" Type="${RELATIONS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="${RELATIONS}/styles" Target="styles.xml"/></Relationships>`,
    // Style 1: bold; both are „Text“ (format 49).
    "xl/styles.xml": `<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf numFmtId="49" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${headings.length}" width="24" style="0" customWidth="1"/></cols><sheetData>${row(headings, 1, 1)}${row(example, 2, 0)}</sheetData></worksheet>`,
  };
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([name, text]) => [name, strToU8(HEAD + text)])
    )
  );
}

export const templateName = (target: ImportTarget): string =>
  `Vorlage ${IMPORT_TARGETS[target].name}.xlsx`;
