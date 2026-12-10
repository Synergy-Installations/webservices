/**
 * Texts of the templates panel (Vorlagen) in the steps of an Anfrage —
 * pure, so they can be tested without React.
 */
import { TEMPLATE_SERVICES } from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import type { TemplateComparison } from "@com.synergy/frontend-backend-dashboard/templateMatching";

/** Names of services, e.g. ["PV-Module", "Speicher"]. */
export const serviceLabels = (keys: readonly string[]): string[] =>
  keys.map((key) => TEMPLATE_SERVICES[key]?.label ?? key);

/** One line on how a template fits the Anfrage. */
export const fitText = (row: TemplateComparison): string => {
  if (row.fits && row.matched.length) {
    return `Passt zur Anfrage: ${serviceLabels(row.matched).join(", ")}`;
  }
  if (row.fits) return "Passt zu jeder Anfrage";
  return `Nicht in der Anfrage: ${serviceLabels(row.missing).join(", ")}`;
};

/** What the Anfrage asks for beyond a template that fits, else "". */
export const notCoveredText = (row: TemplateComparison): string =>
  row.fits && row.matched.length && row.notCovered.length
    ? `Nicht in der Vorlage: ${serviceLabels(row.notCovered).join(", ")}`
    : "";

/** Badge of a template; null for one that does not fit. */
export const badgeText = (row: TemplateComparison): string | null => {
  if (row.recommended) return "Empfohlen";
  if (!row.fits) return null;
  return notCoveredText(row) ? "Passt zum Teil" : "Passt";
};

/**
 * Hint if even the recommended template does not cover everything the
 * Anfrage asks for: templates can be added one after the other.
 */
export const combineHint = (rows: readonly TemplateComparison[]): string => {
  const best = rows.find((row) => row.recommended);
  return best && notCoveredText(best)
    ? "Keine Vorlage deckt alles ab. Sie können mehrere nacheinander anlegen, doppelte Schritte entstehen nicht."
    : "";
};

/** How many steps of the template the Anfrage has already. */
export const stepCountText = (row: TemplateComparison): string => {
  const total = row.steps.length;
  const there = total - row.missingSteps;
  if (!there) return total === 1 ? "1 Schritt" : `${total} Schritte`;
  return `${there} von ${total} Schritten schon da`;
};

/** Text of the button that applies the template. */
export const applyLabel = (
  row: TemplateComparison,
  hasSteps: boolean
): string => {
  if (!row.missingSteps) return "Alle Schritte da";
  if (!hasSteps) return "Schritte anlegen";
  return row.missingSteps === 1
    ? "1 fehlenden Schritt ergänzen"
    : `${row.missingSteps} fehlende Schritte ergänzen`;
};

/** Notice after a template was applied. */
export const appliedText = (result: {
  created: { _id: string; title: string }[];
  currentStepId: string | null;
}): string => {
  const count = result.created.length;
  if (!count) return "Alle Schritte der Vorlage sind schon da.";
  const created =
    count === 1 ? "1 Schritt angelegt." : `${count} Schritte angelegt.`;
  const current = result.currentStepId
    ? result.created.find((step) => step._id === result.currentStepId)
    : undefined;
  return current
    ? `${created} „${current.title}“ ist jetzt der aktuelle Schritt.`
    : created;
};

/** Error of the request (RTK Query) as a sentence for the panel. */
export const templateErrorText = (error: unknown): string => {
  const { status, data } = (error ?? {}) as {
    status?: unknown;
    data?: { error?: unknown };
  };
  if (status === 403) {
    return "Schritte aus Vorlagen anlegen dürfen nur Admins und wer Projekte anlegen darf.";
  }
  if (status === 404) return "Diese Anfrage gibt es nicht (mehr).";
  if (
    status === 400 &&
    typeof data?.error === "string" &&
    data.error !== "Invalid request"
  ) {
    return data.error;
  }
  return "Das hat nicht geklappt. Bitte noch einmal versuchen.";
};
