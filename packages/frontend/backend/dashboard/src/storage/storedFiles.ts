/**
 * Stored files on the server: read one, or store one as a file of an Anfrage.
 * Nothing here belongs into the browser; it uses `submitFileUrl`.
 *
 * Env:
 *   BUNNY_PRIVATE_HOSTNAME    pull zone that only answers signed addresses
 *   BUNNY_PRIVATE_TOKEN_KEY   its key ("URL Token Authentication Key")
 *   BUNNY_PULL_HOSTNAME       the public pull zone, as long as the two above
 *                             are not set
 *   BUNNY_UPLOAD_ENDPOINT, UPLOAD_TOKEN_SECRET   for storing
 */
import type { StoredFile } from "../auth/submitInput";
import { currentCompanyId } from "../platform/companyContext";
import {
  buildUserUploadPath,
  normalizeUploadContentType,
  uploadEndpoint,
} from "./bunny";
import { isFileOfCompany } from "./companyFolder";
import { ASSET_HOST } from "./ownFiles";
import {
  encodeStoragePath,
  SIGNED_URL_SECONDS,
  signFileUrl,
} from "./signedUrl";
import { isCustomerFilePath } from "./submitFiles";
import { issueUploadToken } from "./uploadToken";

type Env = Record<string, string | undefined>;

function baseUrl(host: string): string {
  const trimmed = host.trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** The private pull zone; null as long as it is not set up. */
export function privateZone(
  env: Env = process.env
): { baseUrl: string; key: string } | null {
  const host = env.BUNNY_PRIVATE_HOSTNAME?.trim();
  const key = env.BUNNY_PRIVATE_TOKEN_KEY?.trim();
  if (host && key) return { baseUrl: baseUrl(host), key };
  if (host || key) {
    console.warn(
      "Files: BUNNY_PRIVATE_HOSTNAME and BUNNY_PRIVATE_TOKEN_KEY are only used together."
    );
  }
  return null;
}

/**
 * A path can come out of the database of a company and still name a file of
 * another one, because browsers send paths. Here it ends.
 */
function refuseForeignFile(path: string): void {
  if (!isCustomerFilePath(path)) throw new Error("Not a file of an Anfrage.");
  if (!isFileOfCompany(path, currentCompanyId())) {
    throw new Error("A file of another company.");
  }
}

/** Signed address of a stored file; null if there is no private zone yet. */
export async function signedFileUrl(
  path: string,
  options: { env?: Env; now?: Date } = {}
): Promise<string | null> {
  refuseForeignFile(path);
  const zone = privateZone(options.env);
  if (!zone) return null;
  const now = (options.now ?? new Date()).getTime();
  return signFileUrl({
    ...zone,
    path,
    expires: Math.floor(now / 1000) + SIGNED_URL_SECONDS,
  });
}

function openFileUrl(path: string, env: Env = process.env): string {
  const zone = env.STORAGE_ZONE_NAME?.trim();
  const host =
    env.BUNNY_PULL_HOSTNAME?.trim() ||
    (zone ? `${zone}.b-cdn.net` : ASSET_HOST);
  return `${baseUrl(host)}${encodeStoragePath(path)}`;
}

/**
 * Fetches a stored file from the server. The address stays here: pass the
 * body on, never the `url` of the answer. `range` is the header of a video
 * player.
 */
export async function fetchStoredFile(
  path: string,
  options: { range?: string | null; signal?: AbortSignal } = {}
): Promise<Response> {
  refuseForeignFile(path);
  const url = (await signedFileUrl(path)) ?? openFileUrl(path);
  return fetch(url, {
    cache: "no-store",
    signal: options.signal,
    headers: {
      Accept: "*/*",
      // Otherwise length and range would be those of the packed file.
      "Accept-Encoding": "identity",
      ...(options.range ? { Range: options.range } : {}),
    },
  });
}

/** A stored file with its bytes, e.g. a photo for a PDF. Throws if it fails. */
export async function readStoredFile(path: string): Promise<{
  bytes: Buffer;
  contentType: string;
}> {
  const response = await fetchStoredFile(path);
  if (!response.ok) {
    throw new Error(`Stored file could not be read (${response.status}).`);
  }
  return {
    bytes: Buffer.from(await response.arrayBuffer()),
    contentType:
      response.headers.get("content-type") ?? "application/octet-stream",
  };
}

/**
 * Stores bytes made on the server (a PDF) as a file of this Anfrage, the same
 * way the browser uploads: with a token, so the storage key is not needed.
 * Keep the answer in a step, folder or document; `submitFileUrl` shows it.
 */
export async function storeSubmitFile(input: {
  submitId: string;
  stepId?: string;
  filename: string;
  contentType: string;
  bytes: Uint8Array;
}): Promise<StoredFile> {
  const secret = process.env.UPLOAD_TOKEN_SECRET;
  if (!secret) throw new Error("UPLOAD_TOKEN_SECRET is not configured.");
  const path = buildUserUploadPath({
    companyId: currentCompanyId(),
    area: "dashboard",
    scopeKey: input.stepId
      ? `${input.submitId}-${input.stepId}`
      : input.submitId,
    filename: input.filename,
  });
  const contentType = normalizeUploadContentType(input.contentType);
  const token = await issueUploadToken(
    {
      path,
      contentType,
      maxBytes: input.bytes.byteLength,
      exp: Math.floor(Date.now() / 1000) + 10 * 60,
    },
    secret
  );
  const response = await fetch(`${uploadEndpoint()}/${path}`, {
    method: "PUT",
    headers: { "Content-Type": contentType, "X-Upload-Token": token },
    body: input.bytes as unknown as BodyInit,
  });
  if (!response.ok) {
    throw new Error(`File could not be stored (${response.status}).`);
  }
  return {
    name: input.filename,
    filePath: `/${path}`,
    size: input.bytes.byteLength,
    type: contentType,
    status: "uploaded",
    createdAt: new Date(),
  };
}
