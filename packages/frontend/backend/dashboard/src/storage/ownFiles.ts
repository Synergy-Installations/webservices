/** Checks for file paths and links that come back from the browser. */

/** What `buildFunnelSessionId` in the funnel produces; never contains a "/". */
export const FUNNEL_SESSION_ID_PATTERN = /^[\w.-]{8,128}$/;

/** True if `buildUploadPath` can have created this path for this session. */
export function isFunnelUploadPath(
  path: string,
  funnelSessionId: string
): boolean {
  if (!FUNNEL_SESSION_ID_PATTERN.test(funnelSessionId)) return false;
  const folder = `funnel-uploads/${funnelSessionId}/`;
  if (!path.startsWith(folder)) return false;
  const filename = path.slice(folder.length);
  return /^[\w.-]+$/.test(filename) && !/^\.+$/.test(filename);
}

/** Pull zone of the website; also has the pictures of the public pages. */
export const ASSET_HOST = "synergy-webservices-assets.b-cdn.net";

function ownHosts(): string[] {
  const pull = process.env.BUNNY_PULL_HOSTNAME?.trim();
  if (!pull) return [ASSET_HOST];
  try {
    const url = new URL(/^https?:\/\//i.test(pull) ? pull : `https://${pull}`);
    return [ASSET_HOST, url.hostname];
  } catch {
    return [ASSET_HOST];
  }
}

/** The normalized link if it points to our own storage, otherwise null. */
export function ownFileUrl(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  // The contact form builds its links as "<host>./path".
  const hostname = url.hostname.replace(/\.$/, "");
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !ownHosts().includes(hostname)
  ) {
    return null;
  }
  url.hostname = hostname;
  return url.href;
}
