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

export type UploadGrant = {
  token: string;
  uploadUrl: string;
  /** Storage path without a leading slash. */
  path: string;
  /** Content type the PUT must use (normalized by the API). */
  contentType: string;
  expiresAt: number;
};

export async function requestUploadGrant(
  tokenUrl: string,
  body: Record<string, unknown>
): Promise<UploadGrant> {
  const response = await fetch(apiPath(tokenUrl), {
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
  const response = await fetch(buildUploadUrl(grant.uploadUrl, grant.path), {
    method: "PUT",
    headers: {
      "X-Upload-Token": grant.token,
      "Content-Type": grant.contentType,
    },
    body: file,
  });
  if (!response.ok) {
    throw new Error(`upload ${response.status}`);
  }
}

function buildUploadUrl(uploadUrl: string, path: string): string {
  const endpoint = uploadUrl.trim().replace(/\/+$/, "");
  const absoluteEndpoint = /^https?:\/\//i.test(endpoint)
    ? endpoint
    : `https://${endpoint.replace(/^\/+/, "")}`;
  return `${absoluteEndpoint}/${path.replace(/^\/+/, "")}`;
}
