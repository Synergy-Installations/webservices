/**
 * E-mail addresses as the dashboard stores and compares them — pure, no
 * database. Used by invitations and by Anfragen entered by hand.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_EMAIL_LENGTH = 254;

/** E-mail address as it is stored and compared: trimmed, lower-case. */
export function normalizeEmailAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (!email || email.length > MAX_EMAIL_LENGTH) return null;
  return EMAIL_PATTERN.test(email) ? email : null;
}
