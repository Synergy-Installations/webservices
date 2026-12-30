/** What to say if the settings page could not save. */

export interface SettingsProblem {
  message: string;
  /** Sentence for each wrong field, by its name. */
  fields: Record<string, string | undefined>;
}

const FAILED =
  "Nicht gespeichert. Ihre Eingaben stehen noch da, bitte gleich noch einmal versuchen.";

export const FIELDS_WRONG = "Bitte die markierten Felder prüfen.";

/** Reads the answer of a refused save (RTK Query error). */
export function settingsProblem(error: unknown): SettingsProblem {
  const answer = error as {
    status?: unknown;
    data?: { fields?: unknown };
  } | null;
  if (answer?.status === 401 || answer?.status === 403) {
    return {
      message:
        "Nicht gespeichert. Das dürfen nur Administratoren, die angemeldet sind.",
      fields: {},
    };
  }
  const fields = answer?.data?.fields;
  if (answer?.status === 400 && fields && typeof fields === "object") {
    return {
      message: FIELDS_WRONG,
      fields: fields as SettingsProblem["fields"],
    };
  }
  return { message: FAILED, fields: {} };
}
