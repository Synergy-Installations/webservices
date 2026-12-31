/**
 * Signing in to the app through the browser (PKCE, RFC 7636) — pure.
 *
 * The app keeps a secret and shows the browser only its hash, the
 * `challenge`. After the sign-in the browser hands the app a code. Only code
 * and secret together are worth a session; the code alone, which passes
 * through a link, is not.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** The way from the browser back into the app takes a second or two. */
export const LOGIN_CODE_SECONDS = 2 * 60;
/** The app uses the ticket at once. */
export const LOGIN_TICKET_SECONDS = 60;

/** 32 bytes as the app and `newLoginCode` write them. */
const SECRET = /^[A-Za-z0-9_-]{43}$/;

export const isLoginSecret = (value: unknown): value is string =>
  typeof value === "string" && SECRET.test(value);

export const newLoginCode = (): string => randomBytes(32).toString("base64url");

/** What the database keeps of a code, and the challenge of a secret. */
export const loginHash = (value: string): string =>
  createHash("sha256").update(value).digest("base64url");

export function fitsChallenge(verifier: string, challenge: string): boolean {
  const actual = Buffer.from(loginHash(verifier));
  const expected = Buffer.from(challenge);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
