/**
 * Signed address of a file in the Bunny pull zone that only answers signed
 * requests ("Token Authentication", HMAC-SHA256 tokens). Pure; the key is only
 * ever passed in on the server.
 *
 * token = "HS256-" + base64url(HMAC-SHA256(key, path + expires + parameters))
 * https://bunny.net/docs/cdn/security/token-authentication/advanced
 */

/** How long a signed address works. */
export const SIGNED_URL_SECONDS = 5 * 60;

function base64Url(bytes: Uint8Array): string {
  let text = "";
  bytes.forEach((byte) => (text += String.fromCharCode(byte)));
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Path of a stored file as it stands in an address (old names have spaces). */
export function encodeStoragePath(path: string): string {
  return `/${path
    .replace(/^\/+/, "")
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

export async function signFileUrl(input: {
  /** "https://<zone>", without a trailing slash. */
  baseUrl: string;
  /** Stored path, not encoded. */
  path: string;
  key: string;
  /** Unix seconds from which the address no longer works. */
  expires: number;
}): Promise<string> {
  const url = new URL(`${input.baseUrl}${encodeStoragePath(input.path)}`);
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(input.key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  // Bunny compares with the path as it is requested, so with the encoded one.
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${url.pathname}${input.expires}`)
  );
  url.searchParams.set(
    "token",
    `HS256-${base64Url(new Uint8Array(signature))}`
  );
  url.searchParams.set("expires", String(input.expires));
  return url.href;
}
