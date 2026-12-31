/**
 * „Daten mitnehmen“ — pure: how a record becomes a line of a table, what the
 * explanation in the package says, and what the page shows of it.
 */
import { amount, BOM, csvText } from "../closing/invoiceExport";
import { formatDay, isDayKey, isObject } from "../platform/inputs";
import type { Column, ColumnKind } from "./dataAreas";

export type ExportState = "working" | "ready" | "failed" | "expired";

/** A package as the page of the admins shows it. */
export interface ExportView {
  id: string;
  state: ExportState;
  /** ISO times. */
  askedAt: string;
  askedBy: string;
  doneAt: string | null;
  expiresAt: string | null;
  /** 0 to 100, about. */
  progress: number;
  parts: { id: string; name: string; what: string; size: number }[];
  /** So many files were not in the storage any more. */
  missing: number;
}

export interface ExportPage {
  exports: ExportView[];
  /** How long a package can be fetched. */
  days: number;
  /** Null: another one can be asked for. */
  whyNot: string | null;
}

/** So many in a day: each reads everything there is. */
export const EXPORTS_PER_DAY = 3;

/** Names for the ids in a record. */
export interface Names {
  person: (id: string) => string;
  project: (id: string) => string;
}

// --- Tables ---------------------------------------------------------------

const VIENNA = new Intl.DateTimeFormat("de-AT", {
  timeZone: "Europe/Vienna",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const momentText = (at: Date): string => VIENNA.format(at).replace(",", "");

const numberText = (value: number): string => String(value).replace(".", ",");

const isId = (text: string): boolean => /^[0-9a-f]{24}$/.test(text);

function cellText(
  value: unknown,
  kind: ColumnKind | undefined,
  names: Names
): string {
  if (kind === "person") return names.person(String(value));
  if (kind === "project") return names.project(String(value));
  if (kind === "address") return String(value).replace(/\s*\r?\n\s*/g, ", ");
  if (kind === "euro") {
    return typeof value === "number" ? amount(value) : "";
  }
  if (kind === "fieldOrPerson") {
    const text = String(value);
    return isId(text) ? names.person(text) : text;
  }
  if (typeof kind === "function") return kind(value);
  if (kind) return kind[String(value)] ?? String(value);
  if (value instanceof Date) return momentText(value);
  if (typeof value === "boolean") return value ? "ja" : "nein";
  if (typeof value === "number") return numberText(value);
  if (isDayKey(value)) return formatDay(value);
  if (isObject(value) && !("_bsontype" in value)) return JSON.stringify(value);
  return String(value);
}

/**
 * One line for each record, for Excel. `read` gives every value at a path;
 * several of them stand in one field.
 */
export function tableOf(
  columns: readonly Column[],
  records: readonly Record<string, unknown>[],
  names: Names,
  read: (record: unknown, path: string) => unknown[]
): string {
  const lines = [
    columns.map(([, name]) => csvText(name)),
    ...records.map((record) =>
      columns.map(([path, , kind]) =>
        csvText(
          read(record, path)
            .map((value) => cellText(value, kind, names))
            .filter(Boolean)
            .join("; ")
        )
      )
    ),
  ];
  return `${BOM}${lines.map((line) => line.join(";")).join("\r\n")}\r\n`;
}

/** Ours at every depth: whose record it is, ids of the login service. */
const NEVER = new Set(["tenantId", "__v", "userAuthId"]);

/** The record as it is stored, without the fields that stay here. */
export function withoutFields(
  record: unknown,
  without: readonly string[],
  at = ""
): unknown {
  if (Array.isArray(record)) {
    return record.map((entry) => withoutFields(entry, without, at));
  }
  const entries =
    record instanceof Map
      ? Array.from(record.entries())
      : isPlain(record)
        ? Object.entries(record)
        : null;
  if (!entries) return Buffer.isBuffer(record) ? undefined : record;
  return Object.fromEntries(
    entries.flatMap(([key, value]) => {
      const path = at ? `${at}.${key}` : String(key);
      return NEVER.has(String(key)) || without.includes(path) || isBytes(value)
        ? []
        : [[key, withoutFields(value, without, path)]];
    })
  );
}

/** Pictures and files are packed as files, never as numbers in a text. */
const isBytes = (value: unknown): boolean =>
  Buffer.isBuffer(value) ||
  (isObject(value) &&
    (value as { _bsontype?: unknown })._bsontype === "Binary");

const isPlain = (value: unknown): value is Record<string, unknown> =>
  isObject(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));

// --- Explanation ----------------------------------------------------------

/** „Rechnungen (2)“: the second piece of the same area. */
export const pieceName = (area: string, piece: number): string =>
  piece > 1 ? `${area} (${piece})` : area;

/** Goes into the first package as „Bitte zuerst lesen.txt“. */
export function explanation(input: {
  company: string;
  at: Date;
  areas: readonly string[];
  /** What is not in it, and why. */
  left: readonly { name: string; why: string }[];
  days: number;
}): string {
  const { company, at, areas, left, days } = input;
  return [
    `Die Daten von ${company}`,
    `Stand: ${momentText(at)}`,
    "",
    "WAS IST DRIN?",
    "",
    "Pakete „Daten 1“, „Daten 2“ und so weiter:",
    "Für jeden Bereich zwei Dateien mit demselben Namen.",
    "- Ordner „Tabellen“: zum Lesen, öffnet sich mit Excel (Endung .csv).",
    "  Hier steht das Wichtigste.",
    "- Ordner „Vollständig“: alles, was gespeichert ist, für ein anderes",
    "  Programm (Endung .json).",
    "Gibt es sehr viele Einträge, stehen sie in mehreren Dateien: „Schritte“,",
    "„Schritte (2)“ und so weiter. Gibt es zu einem Bereich nichts, fehlen",
    "seine Dateien.",
    "",
    "Pakete „Dateien 1“, „Dateien 2“ und so weiter:",
    "Fotos, Pläne und PDFs, in einem Ordner je Projekt. Entpacken Sie alle",
    "Pakete in denselben Ordner, dann liegen die Dateien eines Projekts",
    "beieinander. Sehr große Dateien, zum Beispiel Videos, gibt es einzeln.",
    "",
    "DIE BEREICHE",
    "",
    ...areas.map((name) => `- ${name}`),
    "",
    "GUT ZU WISSEN",
    "",
    "- Lange Kennungen wie 64f0c2… sind die internen Nummern. In den Dateien",
    "  unter „Vollständig“ steht oben, welche Person und welches Projekt",
    "  dahinter steckt.",
    "- Beträge stehen in den Tabellen in Euro, unter „Vollständig“ in Cent.",
    "- Uhrzeiten gelten in den Tabellen für Wien.",
    "- Dateien aus dem Kontaktformular Ihrer Website stehen in den E-Mails,",
    "  die Sie dazu bekommen haben.",
    "- Projekte anderer Firmen, für die Sie arbeiten, gehören diesen Firmen",
    "  und sind nicht dabei.",
    `- Im Dashboard können Sie die Pakete ${days} Tage lang holen. Danach`,
    "  werden sie gelöscht. Sie können jederzeit neue anfordern.",
    "- Die Pakete enthalten persönliche Daten Ihrer Kunden und Mitarbeiter.",
    "  Bitte bewahren Sie sie sicher auf.",
    "",
    "WAS IST NICHT DRIN?",
    "",
    "Passwörter und Schlüssel zu anderen Diensten, geheime Adressen von",
    "Kalendern, und:",
    ...left.map(({ name, why }) => `- ${name}: ${why}`),
    "",
  ].join("\r\n");
}

// --- Page -----------------------------------------------------------------

/** „12,4 MB“ */
export const sizeText = (bytes: number): string =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${numberText(Math.round(bytes / 1024 / 102.4) / 10)} MB`;

export const partText = (kind: string, count: number): string => {
  const amount = count.toLocaleString("de-AT");
  if (kind === "single") return "Eine große Datei";
  if (kind === "files") return count === 1 ? "Eine Datei" : `${amount} Dateien`;
  return count === 1 ? "Ein Eintrag" : `${amount} Einträge`;
};
