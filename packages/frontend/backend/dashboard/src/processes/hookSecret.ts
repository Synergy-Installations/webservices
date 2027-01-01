/**
 * The secrets of „Abläufe“ for other programs. They are worked out from a
 * random value in the database and the secret of the server, so neither of
 * the two is enough, and nothing that could be used stands in the database.
 * Server only.
 */
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { currentCompanyId } from "../platform/companyContext";

/** The one that signs uploads. Another one makes all of them new. */
const serverSecret = (): string =>
  process.env.UPLOAD_TOKEN_SECRET?.trim() ?? "";
export const mayHaveHooks = (): boolean => !!serverSecret();

export const newNonce = (): string => randomBytes(24).toString("base64url");

type What = "address" | "in" | "out";

/** Of the company of the frame. */
export function hookSecret(what: What, nonce: string): string {
  if (!mayHaveHooks()) throw new Error("UPLOAD_TOKEN_SECRET is not set");
  return createHmac("sha256", serverSecret())
    .update(`process-hook:${what}:${currentCompanyId()}:${nonce}`)
    .digest("base64url");
}

export const addressHash = (address: string): string =>
  createHash("sha256").update(`process-hook:${address}`).digest("hex");

const sameText = (a: string, b: string): boolean => {
  const [left, right] = [a, b].map((text) =>
    createHash("sha256").update(text).digest()
  );
  return timingSafeEqual(left, right);
};

export const HOOK_HEADERS = {
  signature: "x-ablauf-signatur",
  key: "x-ablauf-schluessel",
  /** The same one again is the same message. */
  id: "x-ablauf-kennung",
} as const;

/** A signed message counts that long, in both directions. */
const VALID_MS = 5 * 60 * 1000;

const signed = (secret: string, seconds: number, body: string): string =>
  createHmac("sha256", secret).update(`${seconds}.${body}`).digest("hex");

/** „t=1798797600,v1=…“: when, and the HMAC-SHA-256 of „<t>.<body>“. */
export function signatureFor(secret: string, body: string, now: Date): string {
  const seconds = Math.floor(now.getTime() / 1000);
  return `t=${seconds},v1=${signed(secret, seconds, body)}`;
}

export function isSignatureRight(
  header: string,
  secret: string,
  body: string,
  now: Date
): boolean {
  const match = /^t=(\d{1,12}),v1=([a-f0-9]{64})$/.exec(header.trim());
  if (!match) return false;
  const seconds = Number(match[1]);
  if (Math.abs(now.getTime() - seconds * 1000) > VALID_MS) return false;
  return sameText(match[2], signed(secret, seconds, body));
}

/**
 * Does the sender know the secret of this process? Either by signing, which
 * is better, or by sending the key itself, which every program can do.
 */
export function knowsSecret(
  headers: Headers,
  secret: string,
  body: string,
  now: Date
): boolean {
  const signature = headers.get(HOOK_HEADERS.signature);
  // Whoever signs is not let in by something else.
  if (signature) return isSignatureRight(signature, secret, body, now);
  const key =
    headers.get(HOOK_HEADERS.key) ??
    /^Bearer\s+(.+)$/i.exec(headers.get("authorization") ?? "")?.[1];
  return !!key && sameText(key.trim(), secret);
}
