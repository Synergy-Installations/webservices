/**
 * What a visitor gets along with a questionnaire: which version they began,
 * when, and a random number for their files. Signed, so that nobody can make
 * one up; it stays in the page, there is no cookie. Names no person. Server
 * only.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isObject } from "../platform/inputs";

export interface Visit {
  formId: string;
  version: number;
  /** When the page was opened, in milliseconds. */
  at: number;
  session: string;
}

/** A tab can stay open for some days. */
const VALID_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The one that signs uploads: without it no file could be sent anyway. While
 * developing without it nothing is signed.
 */
const secretOf = (): string => process.env.UPLOAD_TOKEN_SECRET?.trim() ?? "";

const signatureOf = (payload: string, secret: string): Buffer =>
  createHmac("sha256", secret)
    .update(`questionnaire-visit:${payload}`)
    .digest();

export function startVisit(
  form: { id: string; version: number },
  now = Date.now(),
  secret = secretOf()
): string {
  const visit: Visit = {
    formId: form.id,
    version: form.version,
    at: now,
    session: randomBytes(12).toString("hex"),
  };
  const payload = Buffer.from(JSON.stringify(visit)).toString("base64url");
  return secret
    ? `${payload}.${signatureOf(payload, secret).toString("base64url")}`
    : payload;
}

/** Null if it is not ours or too old. */
export function readVisit(
  value: unknown,
  now = Date.now(),
  secret = secretOf()
): Visit | null {
  if (typeof value !== "string" || value.length > 1000) return null;
  const [payload, signature = ""] = value.split(".");
  if (secret) {
    const sent = Buffer.from(signature, "base64url");
    const right = signatureOf(payload, secret);
    if (sent.length !== right.length || !timingSafeEqual(sent, right)) {
      return null;
    }
  }
  try {
    const visit: unknown = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    );
    if (
      !isObject(visit) ||
      typeof visit.formId !== "string" ||
      typeof visit.version !== "number" ||
      typeof visit.at !== "number" ||
      typeof visit.session !== "string" ||
      !/^[a-f0-9]{24}$/.test(visit.session)
    ) {
      return null;
    }
    const { formId, version, at, session } = visit;
    return at <= now + 60_000 && now - at <= VALID_MS
      ? { formId, version, at, session }
      : null;
  } catch {
    return null;
  }
}

/** The folder for the files of one visit, see buildUserUploadPath. */
export const visitFolder = (visit: Visit): string =>
  `fragebogen-${visit.session}`;

/** Was this path given out in this visit? */
export const isFileOfVisit = (path: string, visit: Visit): boolean =>
  !path.includes("..") &&
  path.split("/").slice(-3, -1).join("/") === `funnel/${visitFolder(visit)}`;
