/** What can go wrong in the background, for the Fehlerbericht — pure. */
export const FAILURE_KINDS = {
  mail: "E-Mail aus dem Dashboard nicht verschickt",
  appointmentMail: "E-Mails zu einem Montagetermin nicht verschickt",
  formMail: "E-Mail von einem Formular der Website nicht verschickt",
  auditLog: "Eintrag im Änderungsprotokoll fehlt",
  event: "Automatische Folge einer Aktion nicht erledigt",
} as const;
export type FailureKind = keyof typeof FAILURE_KINDS;

export interface FailureEntry {
  kind: FailureKind;
  submitId: string | null;
  code: string;
  at: Date;
}

/**
 * A short code like „EAUTH“ or „ValidationError“. Never the message: that
 * often has the address of the customer in it.
 */
export function failureCode(error: unknown): string {
  const { code, name } = (error ?? {}) as { code?: unknown; name?: unknown };
  const found = [code, name].find(
    (value) => typeof value === "string" || typeof value === "number"
  );
  const text = String(found ?? "");
  return /^[\w.-]{1,40}$/.test(text) ? text : "";
}

/** The Anfrage a mail is about: every link of the dashboard names it. */
export const submitIdIn = (text: string): string | null =>
  /\/submits\/([a-f\d]{24})(?![a-f\d])/i.exec(text)?.[1] ?? null;
