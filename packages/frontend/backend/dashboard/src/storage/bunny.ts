/**
 * Bunny.net helpers (Vercel-side only).
 *
 * Vercel's responsibilities collapsed to:
 *   1. Build a storage path
 *   2. Tell the browser where to PUT the file (the Bunny Edge Script endpoint)
 *
 * Reading a stored file: `storedFiles.ts`.
 *
 * The actual file body never passes through any Vercel route. Uploads go
 * direct: browser → Bunny Edge Script → Bunny Storage.
 *
 * Required env (Vercel):
 *   BUNNY_UPLOAD_ENDPOINT     e.g. "https://upload.synergie.cc"
 *                             — the public hostname mapped to the Edge Script
 */

import { companyRoot } from "./companyFolder";

const UPLOAD_ENDPOINT = process.env.BUNNY_UPLOAD_ENDPOINT;

function publicBaseUrl(envName: string, value: string | undefined): string {
  const trimmed = value?.trim().replace(/\/+$/, "");
  if (!trimmed) {
    throw new Error(`${envName} is not configured.`);
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

// --------------------------------------------------------------------------
//  Path generation
// --------------------------------------------------------------------------

export function buildUploadPath(opts: {
  companyId: string;
  funnelSessionId: string;
  filename: string;
}): string {
  const safeName = opts.filename
    .normalize("NFKD")
    .replace(/[^\w.\-]/g, "_")
    .slice(0, 200);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const root = companyRoot("funnel-uploads", opts.companyId);
  return `${root}${opts.funnelSessionId}/${stamp}-${safeName}`;
}

// --------------------------------------------------------------------------
//  Plain user uploads (contact form, funnel "file-upload", dashboard)
// --------------------------------------------------------------------------

/**
 * Size caps for plain uploads. Anonymous uploads (contact form, funnel) get a
 * tighter cap than logged-in dashboard users.
 */
export const USER_UPLOAD_MAX_BYTES = {
  public: 100 * 1024 * 1024, // 100 MB
  dashboard: 500 * 1024 * 1024, // 500 MB
} as const;

export type UserUploadArea = "contact-form" | "funnel" | "dashboard";

/**
 * Reduces a value to characters that need no URL encoding ([A-Za-z0-9_.-]),
 * so the signed token path, the PUT URL and the stored download URL are
 * always byte-identical. Leading dots are replaced, so a segment can never be
 * "." or "..".
 */
export function sanitizeStorageSegment(value: string, maxLength = 200): string {
  const cleaned = value
    .normalize("NFKD")
    .replace(/[^\w.\-]/g, "_")
    .replace(/^\.+/, "_")
    .slice(0, maxLength);
  return cleaned || "file";
}

/**
 * Storage path for a plain (non-LLM) upload. Keeps the historic layout so the
 * dashboard and existing download links keep working:
 *   user-upload/<area>/<scopeKey>/synergy-upload-<random>-<filename>
 * (for other companies than the operator below their own folder, see
 * companyFolder.ts).
 * Returned without a leading slash; the dashboard stores it as `/${path}`.
 */
export function buildUserUploadPath(opts: {
  companyId: string;
  area: UserUploadArea;
  scopeKey: string;
  filename: string;
}): string {
  const random = new Uint8Array(6);
  crypto.getRandomValues(random);
  const suffix = Array.from(random, (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
  return (
    companyRoot("user-upload", opts.companyId) +
    [
      opts.area,
      sanitizeStorageSegment(opts.scopeKey, 120),
      `synergy-upload-${suffix}-${sanitizeStorageSegment(opts.filename)}`,
    ].join("/")
  );
}

const CONTENT_TYPE_PATTERN =
  /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;
const CONTENT_TYPE_ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
};

/**
 * Plain uploads accept any well-formed MIME type (photos, plans, videos …).
 * Anything missing or malformed becomes `application/octet-stream`. The
 * browser must PUT with exactly the returned value; the Edge Script compares
 * it with the signed token.
 */
export function normalizeUploadContentType(
  contentType: string | null | undefined
): string {
  const normalized =
    (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  const aliased = CONTENT_TYPE_ALIASES[normalized] ?? normalized;
  return CONTENT_TYPE_PATTERN.test(aliased)
    ? aliased
    : "application/octet-stream";
}

/**
 * The URL the browser PUTs to. The Edge Script is wired (via Bunny CDN
 * configuration) to a public hostname like `upload.synergie.cc`.
 */
export function uploadEndpoint(): string {
  return publicBaseUrl("BUNNY_UPLOAD_ENDPOINT", UPLOAD_ENDPOINT);
}
