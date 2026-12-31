/** Files somebody adds to an own questionnaire. Pure. */
import { isObject, readText } from "../platform/inputs";

export interface FormFile {
  name: string;
  /** Where it is stored, as the upload route gave it. */
  path: string;
  size: number;
  type: string;
}

const PHOTOS = ["jpg", "jpeg", "png", "webp", "gif", "heic", "heif", "avif"];
const DOCUMENTS = [
  "pdf",
  "doc",
  "docx",
  "odt",
  "rtf",
  "txt",
  "xls",
  "xlsx",
  "ods",
  "csv",
];
const MORE = ["mp4", "mov", "webm", "dwg", "dxf", "zip"];

export const FILE_KINDS = {
  all: {
    label: "Fotos und Dokumente",
    endings: [...PHOTOS, ...DOCUMENTS, ...MORE],
  },
  photos: { label: "Nur Fotos", endings: PHOTOS },
  documents: {
    label: "Dokumente (auch fotografiert)",
    endings: [...DOCUMENTS, ...PHOTOS],
  },
} as const satisfies Record<string, { label: string; endings: string[] }>;
export type FileKind = keyof typeof FILE_KINDS;

export const acceptOf = (kind: FileKind): string =>
  FILE_KINDS[kind].endings.map((ending) => `.${ending}`).join(",");

const endingOf = (name: string): string =>
  /\.([a-z0-9]{1,5})$/i.exec(name.trim())?.[1].toLowerCase() ?? "";

export const readFile = (value: unknown): FormFile | null => {
  if (!isObject(value)) return null;
  const name = readText(value.name).slice(0, 200);
  const path = readText(value.path).slice(0, 600);
  const size = typeof value.size === "number" ? Math.round(value.size) : 0;
  return name && path
    ? { name, path, size, type: readText(value.type).slice(0, 100) }
    : null;
};

/** The text that says what is wrong with it, null if nothing is. */
export function fileProblem(
  file: Pick<FormFile, "name" | "size" | "type">,
  kind: FileKind,
  maxFileMb: number
): "fileKind" | "fileSize" | null {
  if (!FILE_KINDS[kind].endings.includes(endingOf(file.name))) {
    return "fileKind";
  }
  // Web pages and drawings with scripts, whatever they are called.
  if (/html|svg|javascript|xml(?!formats)/i.test(file.type)) return "fileKind";
  return file.size > maxFileMb * 1024 * 1024 || file.size <= 0
    ? "fileSize"
    : null;
}
