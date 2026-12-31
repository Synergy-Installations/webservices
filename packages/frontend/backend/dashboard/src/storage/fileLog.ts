/** The log „who opened which file“ as the page for admins shows it. Pure. */
import { isDocumentId } from "../platform/inputs";
import type { FileAccessAction } from "./fileAccess";

/** Where the file was opened, by the `kind` of an entry. */
const PLACES: Record<string, string> = {
  step: "Schritt",
  "step-messages": "Nachricht in einem Schritt",
  chat: "Unterhaltung",
  vault: "Ordner",
  answers: "Angaben zur Anfrage",
  "contact-form": "Kontaktformular",
  offer: "Angebot",
  invoice: "Rechnung",
  signed: "Unterschriebenes",
  paper: "Unterlage",
  handover: "Abschlussmappe",
  task: "Aufgabe",
  extra: "Zusatzleistung",
  field: "Eigenes Feld",
  acceptance: "Abnahmeprotokoll",
  export: "Daten mitnehmen",
};
export const placeOf = (kind: string): string => PLACES[kind] ?? "Datei";

export const FILE_LOG_PAGE_SIZE = 50;

export interface FileLogRow {
  _id: string;
  submitId: string | null;
  /** Title of the project; "" for a file of the contact form. */
  project: string;
  personId: string;
  person: string;
  fileName: string;
  place: string;
  action: FileAccessAction;
  /** How often on this day. */
  count: number;
  /** ISO time of the last one that day. */
  lastAt: string;
}

export interface FileLogChoice {
  project?: string;
  person?: string;
  /** Id of the last entry shown: older ones. */
  before?: string;
}

export function fileLogUrl(choice: FileLogChoice): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(choice)) {
    if (value) query.set(key, value);
  }
  return `dashboard/admin/fileAccess?${query}`;
}

/** Filter of the page; null for ids that are none. */
export function parseFileLogQuery(
  query: URLSearchParams
): Record<string, unknown> | null {
  const filter: Record<string, unknown> = {};
  for (const [param, field] of [
    ["project", "submitId"],
    ["person", "dbUserId"],
  ]) {
    const id = query.get(param);
    if (!id) continue;
    if (!isDocumentId(id)) return null;
    filter[field] = id;
  }
  const before = query.get("before");
  if (before) {
    if (!isDocumentId(before)) return null;
    filter._id = { $lt: before };
  }
  return filter;
}
