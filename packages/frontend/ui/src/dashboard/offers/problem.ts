/** What to say if a request of „Angebote“ or „Partner & Preise“ failed. */

export interface Problem {
  message: string;
  /** Sentence for each wrong field, by its place. */
  fields: Record<string, string | undefined>;
  code?: string;
}

export const FIELDS_WRONG = "Bitte die markierten Felder prüfen.";
const FAILED =
  "Das hat nicht geklappt. Ihre Eingaben stehen noch da, bitte gleich noch einmal versuchen.";

/** Answers of the server that are not meant for users. */
const TECHNICAL = [
  "Unauthorized",
  "Unauthorized or not enough rights",
  "Not found",
  "Invalid request",
  "Server error",
];

/** Reads the answer of a refused request (RTK Query error). */
export function problemOf(error: unknown): Problem {
  const { status, data } = (error ?? {}) as {
    status?: unknown;
    data?: { error?: unknown; code?: unknown; fields?: unknown };
  };
  const fields =
    data?.fields && typeof data.fields === "object"
      ? (data.fields as Problem["fields"])
      : {};
  const sentence =
    typeof data?.error === "string" && !TECHNICAL.includes(data.error)
      ? data.error
      : null;
  const message =
    sentence ??
    (Object.keys(fields).length
      ? FIELDS_WRONG
      : status === 401
        ? "Sie sind nicht mehr angemeldet. Bitte in einem neuen Fenster anmelden und es hier noch einmal versuchen."
        : status === 403
          ? "Dafür fehlt Ihnen das Recht."
          : status === 404
            ? "Das gibt es nicht mehr. Bitte die Seite neu laden."
            : FAILED);
  return {
    message,
    fields,
    ...(typeof data?.code === "string" ? { code: data.code } : {}),
  };
}
