/**
 * Texts of the Vorlage panel in the steps of an Anfrage — pure, so they can
 * be tested without React.
 */
import {
  joinGerman,
  SubmitScope,
} from "@com.synergy/frontend-backend-dashboard/stepTemplates";
import {
  componentLabel,
  handoverLabel,
  scopeIsKnown,
  TemplateStepRow,
} from "@com.synergy/frontend-backend-dashboard/templateMatching";

/**
 * What the Vorlage is built from, as short lines: up to where we mount,
 * what we supply, extras. One line saying so if the Anfrage tells nothing.
 */
export const scopeLines = (scope: SubmitScope): string[] => {
  if (!scopeIsKnown(scope)) {
    return [
      "Die Anfrage sagt nicht, bis wohin wir montieren und was wir liefern. Bitte wählen Sie die Schritte selbst.",
    ];
  }
  return [
    scope.advice && "Aus dem Energieberater auf der Website",
    scope.handover && `Montage bis: ${handoverLabel(scope.handover)}`,
    scope.components.length > 0 &&
      `Wir liefern: ${joinGerman(scope.components.map(componentLabel))}`,
    scope.extraWork && "Mit Zusatzarbeiten",
    scope.specialGround && "Besonderer Untergrund",
  ].filter((line): line is string => !!line);
};

/** The steps ticked at first: the proposed ones that are not there yet. */
export const initialSelection = (rows: readonly TemplateStepRow[]): string[] =>
  rows.filter((row) => row.proposed && !row.exists).map((row) => row.key);

/** Text of the button that creates the ticked steps. */
export const createLabel = (count: number, hasSteps: boolean): string => {
  if (!count) return "Keinen Schritt gewählt";
  if (count === 1) return hasSteps ? "1 Schritt ergänzen" : "1 Schritt anlegen";
  return hasSteps ? `${count} Schritte ergänzen` : `${count} Schritte anlegen`;
};

/** "3 Aufgaben" of a step, to open its list. */
export const taskCountText = (count: number): string =>
  count === 1 ? "1 Aufgabe" : `${count} Aufgaben`;

/** Notice after the steps were created. */
export const appliedText = (result: {
  created: { _id: string; title: string }[];
  currentStepId: string | null;
}): string => {
  const count = result.created.length;
  if (!count) return "Die gewählten Schritte sind schon da.";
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
    return "Schritte aus der Vorlage anlegen dürfen nur Admins und wer Projekte anlegen darf.";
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
