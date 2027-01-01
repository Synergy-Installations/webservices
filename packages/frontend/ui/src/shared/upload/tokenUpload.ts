/**
 * Browser side of the token upload.
 *
 * 1. Ask our API for a short-lived upload token (the API decides who may
 *    upload where and how much).
 * 2. PUT the file to the Bunny Edge Script with that token.
 *
 * The Bunny storage key lives only in the Edge Script; it is never sent to the
 * browser. Same flow as the LLM upload in llm-file-extraction.
 */

import { VisitorError, serverMessage } from "../utils/serverMessage";
import { apiPath } from "@com.synergy/frontend-backend-dashboard/language/languages";

const RETRY_AFTER_MS = 1000;

export type UploadGrant = {
  token: string;
  uploadUrl: string;
  /** Storage path without a leading slash. */
  path: string;
  /** Content type the PUT must use (normalized by the API). */
  contentType: string;
  expiresAt: number;
};

/**
 * Sends once more if the connection broke before an answer came, as it does
 * on a building site; an answer, whatever it says, is final. Only for
 * requests that may arrive twice: a second token is worth the same, and the
 * same file goes to the same place.
 */
async function fetchTwice(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    // „Failed to fetch“; anything else would only happen again.
    if (!(error instanceof TypeError)) throw error;
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
    return fetch(url, init);
  }
}

export async function requestUploadGrant(
  tokenUrl: string,
  body: Record<string, unknown>
): Promise<UploadGrant> {
  const response = await fetchTwice(apiPath(tokenUrl), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    // E.g. the limit for uploads: the server has a sentence for the visitor.
    const reason = await serverMessage(response);
    if (reason) throw new VisitorError(reason);
    throw new Error(`upload token ${response.status}`);
  }
  return (await response.json()) as UploadGrant;
}

export async function putFileWithGrant(
  grant: UploadGrant,
  file: Blob
): Promise<void> {
  const response = await fetchTwice(
    buildUploadUrl(grant.uploadUrl, grant.path),
    {
      method: "PUT",
      headers: {
        "X-Upload-Token": grant.token,
        "Content-Type": grant.contentType,
      },
      body: file,
    }
  );
  if (!response.ok) {
    throw new Error(`upload ${response.status}`);
  }
}

/** `fetch` cannot tell how much has been sent. */
function putOnce(
  grant: UploadGrant,
  file: Blob,
  onProgress: (percent: number) => void
): Promise<number> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", buildUploadUrl(grant.uploadUrl, grant.path));
    request.setRequestHeader("X-Upload-Token", grant.token);
    request.setRequestHeader("Content-Type", grant.contentType);
    request.upload.onprogress = ({ loaded, total, lengthComputable }) => {
      if (lengthComputable && total) {
        onProgress(Math.round((loaded / total) * 100));
      }
    };
    request.onload = () => resolve(request.status);
    request.onerror = () => reject(new TypeError("upload connection"));
    request.ontimeout = request.onerror;
    request.send(file);
  });
}

/** Like `putFileWithGrant`, and says how far it is. */
export async function putFileWithProgress(
  grant: UploadGrant,
  file: Blob,
  onProgress: (percent: number) => void
): Promise<void> {
  const status = await putOnce(grant, file, onProgress).catch(async () => {
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
    return putOnce(grant, file, onProgress);
  });
  if (status < 200 || status >= 300) throw new Error(`upload ${status}`);
}

function buildUploadUrl(uploadUrl: string, path: string): string {
  const endpoint = uploadUrl.trim().replace(/\/+$/, "");
  const absoluteEndpoint = /^https?:\/\//i.test(endpoint)
    ? endpoint
    : `https://${endpoint.replace(/^\/+/, "")}`;
  return `${absoluteEndpoint}/${path.replace(/^\/+/, "")}`;
}
