/** Small Excel files for the tests, made the way Excel makes them. */
import { strToU8, zipSync } from "fflate";

export type TestCell = string | number | { f: string; v: number };

const letter = (index: number) => String.fromCharCode(65 + index);
const xml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

function cell(value: TestCell, at: string): string {
  if (value === "") return "";
  if (typeof value === "number") return `<c r="${at}"><v>${value}</v></c>`;
  if (typeof value === "string") {
    return `<c r="${at}" t="inlineStr"><is><t>${xml(value)}</t></is></c>`;
  }
  return `<c r="${at}"><f>${value.f}</f><v>${value.v}</v></c>`;
}

export function workbook(
  sheets: Record<string, TestCell[][]>,
  merged: Record<string, string[]> = {}
): Uint8Array {
  const names = Object.keys(sheets);
  const files: Record<string, Uint8Array> = {
    "xl/workbook.xml": strToU8(
      `<workbook><sheets>${names
        .map(
          (name, i) =>
            `<sheet name="${xml(name)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`
        )
        .join("")}</sheets></workbook>`
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<Relationships>${names
        .map(
          (_, i) =>
            `<Relationship Id="r${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`
        )
        .join("")}</Relationships>`
    ),
    "xl/vbaProject.bin": strToU8("macro"),
  };
  names.forEach((name, i) => {
    const rows = sheets[name]
      .map((cells, r) =>
        cells.length
          ? `<row r="${r + 1}">${cells.map((value, c) => cell(value, `${letter(c)}${r + 1}`)).join("")}</row>`
          : ""
      )
      .join("");
    const joined = merged[name]?.length
      ? `<mergeCells>${merged[name].map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>`
      : "";
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(
      `<worksheet><sheetData>${rows}</sheetData>${joined}</worksheet>`
    );
  });
  return zipSync(files);
}
