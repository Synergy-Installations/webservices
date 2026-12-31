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
export function settingsProblem(
  error: unknown,
  failed = FAILED
): SettingsProblem {
  const answer = error as {
    status?: unknown;
    data?: { fields?: unknown; error?: unknown; code?: unknown };
  } | null;
  const { fields, error: sentence } = answer?.data ?? {};
  // A whole sentence is meant for people: read-only, limit reached, here to
  // help only, a picture that does not work.
  if (!fields && typeof sentence === "string" && /[.!?]$/.test(sentence)) {
    return { message: sentence, fields: {} };
  }
  if (answer?.status === 401 || answer?.status === 403) {
    return {
      message:
        "Nicht gespeichert. Das dürfen nur Administratoren, die angemeldet sind.",
      fields: {},
    };
  }
  // Somebody else saved meanwhile; the server says what to do.
  if (answer?.status === 409 && !fields && typeof sentence === "string") {
    return { message: sentence, fields: {} };
  }
  if (
    (answer?.status === 400 || answer?.status === 409) &&
    fields &&
    typeof fields === "object"
  ) {
    return {
      message: FIELDS_WRONG,
      fields: fields as SettingsProblem["fields"],
    };
  }
  return { message: failed, fields: {} };
}
