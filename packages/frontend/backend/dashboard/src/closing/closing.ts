/**
 * „Projekt abschließen“: what is still missing before, and who closed it
 * when — pure. The office may close with things missing, but has to say why.
 * Read and stored in closingStore.ts.
 */
import type { WorkSummary } from "../orders/workSummary";
import { isObject, readText } from "../platform/inputs";
import type { FeatureKey } from "../platform/features";

export const CLOSING_LIMITS = { reason: 500 } as const;

export interface ClosingFacts {
  tasks: WorkSummary["tasks"];
  extraServices: Pick<
    WorkSummary["extraServices"],
    "total" | "unchecked" | "withoutPrice" | "waitingForCustomer"
  >;
  isReportReleased: boolean;
  isHandoverReleased: boolean;
}

export const CLOSING_CHECKS = {
  tasks: "Aufgaben",
  photos: "Fotos",
  extraServices: "Zusatzleistungen",
  report: "Arbeitsdokumentation",
  handover: "Abschlussmappe",
} as const;
export type ClosingCheckKey = keyof typeof CLOSING_CHECKS;

export interface ClosingCheck {
  key: ClosingCheckKey;
  label: string;
  isDone: boolean;
  /** What is there or what is missing, in words. */
  text: string;
  /** After /dashboard/submits/<id>: where it can be done. */
  path: string;
}

const count = (value: number, one: string, many: string): string =>
  value === 1 ? `1 ${one}` : `${value} ${many}`;

/**
 * The list before the closing. What belongs to a function that is switched
 * off is left out: nobody could do it.
 */
export function closingChecks(
  facts: ClosingFacts,
  isOn: (feature: FeatureKey) => boolean
): ClosingCheck[] {
  const { tasks, extraServices } = facts;
  const checks: ClosingCheck[] = [];
  const add = (
    key: ClosingCheckKey,
    isDone: boolean,
    done: string,
    missing: string,
    path: string
  ) =>
    checks.push({
      key,
      label: CLOSING_CHECKS[key],
      isDone,
      text: isDone ? done : missing,
      path,
    });

  if (isOn("stepTasks")) {
    add(
      "tasks",
      tasks.open === 0,
      tasks.total ? "Alle erledigt" : "Keine eingetragen",
      count(tasks.open, "Aufgabe ist offen", "Aufgaben sind offen"),
      "/steps"
    );
    add(
      "photos",
      tasks.withoutPhoto === 0,
      "Alle da",
      count(tasks.withoutPhoto, "Foto fehlt", "Fotos fehlen"),
      "/steps"
    );
  }
  if (isOn("extraServices")) {
    const problems = [
      extraServices.unchecked > 0 &&
        `${extraServices.unchecked} noch nicht geprüft`,
      extraServices.withoutPrice > 0 &&
        `${extraServices.withoutPrice} ohne Preis`,
      extraServices.waitingForCustomer > 0 &&
        `${extraServices.waitingForCustomer} vom Kunden noch nicht bestätigt`,
    ].filter(Boolean);
    add(
      "extraServices",
      !problems.length,
      extraServices.total ? "Alle geprüft" : "Keine eingetragen",
      problems.join(", "),
      "/vor-ort"
    );
  }
  if (isOn("workDocuments")) {
    add(
      "report",
      facts.isReportReleased,
      "Freigegeben",
      "Noch nicht freigegeben",
      "/unterlagen"
    );
  }
  if (isOn("handoverFolder")) {
    add(
      "handover",
      facts.isHandoverReleased,
      "Für den Kunden freigegeben",
      "Der Kunde sieht sie noch nicht",
      "/unterlagen"
    );
  }
  return checks;
}

/** „Aufgaben: 2 Aufgaben sind offen“, for the entry of the closing. */
export const missingWords = (checks: readonly ClosingCheck[]): string[] =>
  checks
    .filter((check) => !check.isDone)
    .map(({ label, text }) => `${label}: ${text}`);

/** Somebody closed or opened the project. */
export interface ClosingEntry {
  action: "close" | "reopen";
  at: Date | string;
  /** Mongo id of the user. */
  by: string;
  reason: string;
  /** What was missing at that moment. */
  missing: string[];
}

/** Closed since when; null while the project is open. */
export const closedSince = (
  entries: readonly ClosingEntry[]
): ClosingEntry | null => {
  const last = entries[entries.length - 1];
  return last?.action === "close" ? last : null;
};

/** { action, reason }: with something missing, the reason has to be there. */
export function parseClosing(
  body: unknown,
  { isClosed, missing }: { isClosed: boolean; missing: readonly string[] }
):
  | { value: Pick<ClosingEntry, "action" | "reason" | "missing"> }
  | { error: string } {
  const input = isObject(body) ? body : {};
  const reason = readText(input.reason);
  if (reason.length > CLOSING_LIMITS.reason) {
    return { error: `Bitte höchstens ${CLOSING_LIMITS.reason} Zeichen.` };
  }
  if (input.action === "close") {
    if (isClosed) return { error: "Das Projekt ist schon abgeschlossen." };
    if (missing.length && !reason) {
      return {
        error:
          "Es fehlt noch etwas. Bitte schreiben, warum Sie trotzdem abschließen.",
      };
    }
    return { value: { action: "close", reason, missing: [...missing] } };
  }
  if (input.action === "reopen") {
    return isClosed
      ? { value: { action: "reopen", reason, missing: [] } }
      : { error: "Das Projekt ist offen." };
  }
  return { error: "Bitte „Abschließen“ oder „Wieder öffnen“ wählen." };
}
