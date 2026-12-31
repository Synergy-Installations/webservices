/** Checks for file paths that come back from the browser. */

import { companyRoot } from "./companyFolder";

/** What `buildFunnelSessionId` in the funnel produces; never contains a "/". */
export const FUNNEL_SESSION_ID_PATTERN = /^[\w.-]{8,128}$/;

/** True if `buildUploadPath` can have created this path for this session. */
export function isFunnelUploadPath(
  path: string,
  funnelSessionId: string,
  companyId: string
): boolean {
  if (!FUNNEL_SESSION_ID_PATTERN.test(funnelSessionId)) return false;
  const folder = `${companyRoot("funnel-uploads", companyId)}${funnelSessionId}/`;
  if (!path.startsWith(folder)) return false;
  const filename = path.slice(folder.length);
  return /^[\w.-]+$/.test(filename) && !/^\.+$/.test(filename);
}

/** Pull zone of the website; also has the pictures of the public pages. */
export const ASSET_HOST = "synergy-webservices-assets.b-cdn.net";
