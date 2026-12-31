/**
 * Texts for Anfragen entered by hand („Neue Anfrage“) — pure, so they can be
 * tested without React.
 */
import {
  MANUAL_SOURCE_LABELS,
  ManualSubmitEntry,
  NO_CREATE_RIGHT,
  manualEntryOf,
} from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import { templateStepsForNewSubmit } from "@com.synergy/frontend-backend-dashboard/templateMatching";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";

/** Below the services in the form: which steps the Anfrage will get. */
export function newSubmitStepsHint(services: readonly string[]): string {
  const count = templateStepsForNewSubmit({ manual: { services } }).length;
  return count
    ? `Passend zu den Komponenten werden gleich ${count} Schritte mit angelegt. Sie können sie danach ändern.`
    : "Die Schritte wählen Sie danach aus der Vorlage.";
}

/** Message for a failed „Anlegen“ (RTK Query error). */
export function manualSubmitErrorText(error: unknown): string {
  const status = (error as { status?: unknown } | null)?.status;
  const serverText = (error as { data?: { error?: unknown } } | null)?.data
    ?.error;
  if (status === 403) return NO_CREATE_RIGHT;
  if (status === 400 && typeof serverText === "string" && serverText) {
    return serverText === "Invalid request"
      ? "Bitte die Eingaben prüfen."
      : serverText;
  }
  return "Die Anfrage konnte nicht angelegt werden. Bitte noch einmal versuchen.";
}

/** Message for a failed „Speichern“ of what was typed (RTK Query error). */
export function manualSaveErrorText(error: unknown): string {
  const { status, data } = (error ?? {}) as {
    status?: unknown;
    data?: { error?: unknown } | null;
  };
  return [400, 403, 409].includes(status as number) &&
    typeof data?.error === "string" &&
    data.error !== "Invalid request"
    ? data.error
    : "Das Speichern hat nicht geklappt. Ihre Änderungen stehen noch hier. Bitte versuchen Sie es noch einmal.";
}

/** Who sees the Anfrage after another e-mail address is saved. */
export function emailChangeText(before: string, after: string): string {
  const [from, to] = [before.trim(), after.trim()];
  if (!to) return `Künftig sieht ${from} diese Anfrage nicht mehr.`;
  return from
    ? `Künftig sieht ${to} diese Anfrage, ${from} nicht mehr.`
    : `Künftig sieht ${to} diese Anfrage.`;
}

/** Field errors the server sent with a 400, else {}. */
export function manualSubmitFieldErrors(
  error: unknown
): Record<string, string> {
  const fields = (error as { data?: { fields?: unknown } } | null)?.data
    ?.fields;
  if (!fields || typeof fields !== "object") return {};
  return Object.fromEntries(
    Object.entries(fields as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string"
    )
  );
}

/** One line of the details of an Anfrage entered by hand. */
export interface ManualDetailRow {
  label: string;
  value: string;
}

/**
 * What the office typed, for the project page, without empty fields.
 * Null for funnel Anfragen.
 */
export function manualDetailRows(
  submit: { emailAddress?: unknown; manual?: unknown } | null | undefined
): ManualDetailRow[] | null {
  const manual: ManualSubmitEntry | null = manualEntryOf(submit);
  if (!manual) return null;
  const text = (value: unknown) =>
    typeof value === "string" ? value.trim() : "";
  const name = [text(manual.firstName), text(manual.lastName)]
    .filter(Boolean)
    .join(" ");
  const services = Array.isArray(manual.services)
    ? manual.services.filter((service) => text(service)).join(", ")
    : "";
  const rows: ManualDetailRow[] = [
    { label: "Name", value: name },
    { label: "E-Mail", value: text(submit?.emailAddress) },
    { label: "Telefon", value: text(manual.phone) },
    { label: "Adresse", value: text(manual.address) },
    { label: "Leistungen", value: services },
    { label: "Notiz", value: text(manual.note) },
  ];
  return rows.filter((row) => row.value);
}

/**
 * "Von Hand angelegt (Telefon) von Anna Berger am 10.12.2026" — the parts
 * that are known.
 */
export function manualOriginText(
  submit: { manual?: unknown; createdAt?: unknown } | null | undefined,
  t: Translate = asWritten
): string {
  const manual = manualEntryOf(submit);
  if (!manual) return "";
  const source =
    MANUAL_SOURCE_LABELS[manual.source as keyof typeof MANUAL_SOURCE_LABELS];
  const by =
    typeof manual.createdBy?.name === "string"
      ? manual.createdBy.name.trim()
      : "";
  const date = submit?.createdAt ? new Date(String(submit.createdAt)) : null;
  const day =
    date && !Number.isNaN(date.getTime())
      ? date.toLocaleDateString("de-AT", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        })
      : "";
  return [
    t(source ? `Von Hand angelegt (${t(source)})` : "Von Hand angelegt"),
    by && t(`von ${by}`),
    day && t(`am ${day}`),
  ]
    .filter(Boolean)
    .join(" ");
}
