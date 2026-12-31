/** Where a link leads when it is clicked inside the app. No browser needed. */
import { LOCALES } from "@com.synergy/frontend-backend-dashboard/language/languages";
import locales from "@com.synergy/frontend-shared-internationalization/variables";

export type LinkUse =
  /** A page of the dashboard: stays in the window. */
  | "page"
  /** A file: the device shows it. */
  | "open"
  /** A file: the person chooses where to keep it. */
  | "save"
  /** Everything else: the normal browser. */
  | "outside"
  /** Phone numbers and mail addresses; the app hands them on itself. */
  | "none";

export function pathWithoutLocale(path: string): string {
  const [, first, ...rest] = path.split("/");
  return (locales as readonly string[]).includes(first)
    ? `/${rest.join("/")}`
    : path;
}

/** Is it a page the app shows: the dashboard or the sign-in? */
export const isAppPath = (path: string): boolean =>
  /^\/(dashboard|sign-in)(\/|$)/.test(pathWithoutLocale(path));

/** The page in the browser that signs somebody in to the app. */
export const isHandoverPath = (path: string): boolean =>
  /^\/app-anmeldung(\/|$)/.test(pathWithoutLocale(path));

export function linkUse(link: {
  href: string;
  /** Of the site, `location.origin`. */
  origin: string;
  hasDownload: boolean;
}): LinkUse {
  let url: URL;
  try {
    url = new URL(link.href, link.origin);
  } catch {
    return "none";
  }
  if (url.protocol === "blob:") return link.hasDownload ? "save" : "open";
  if (!/^https?:$/.test(url.protocol)) return "none";
  if (url.origin !== link.origin) return "outside";
  if (/^\/api\//.test(pathWithoutLocale(url.pathname))) {
    const isSaved = link.hasDownload || url.searchParams.has("download");
    return isSaved ? "save" : "open";
  }
  return isAppPath(url.pathname) ? "page" : "outside";
}

/** A path in the dashboard from a notification, or `null`. */
export function dashboardPath(link: string, origin: string): string | null {
  if (!link.startsWith("/")) return null;
  try {
    const url = new URL(link, origin);
    const isOurs =
      url.origin === origin &&
      /^\/dashboard(\/|$)/.test(pathWithoutLocale(url.pathname));
    return isOurs ? url.pathname + url.search : null;
  } catch {
    return null;
  }
}

/** Where to go on after signing in: the page asked for, or the overview. */
export function pageAfterSignIn(
  search: string,
  origin: string,
  locale: string = LOCALES.de
): string {
  const wanted = new URLSearchParams(search).get("redirect_url") ?? "";
  // Clerk writes the whole address.
  const path = wanted.startsWith(`${origin}/`)
    ? wanted.slice(origin.length)
    : wanted;
  return dashboardPath(path, origin) ?? `/${locale}/dashboard`;
}

const ENDINGS: Record<string, string> = {
  "application/pdf": "pdf",
  "application/zip": "zip",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "text/csv": "csv",
  "text/plain": "txt",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

/** The name in „Content-Disposition“, which may be written in two ways. */
function nameInHeader(disposition: string | null): string | null {
  const encoded = /filename\*=(?:UTF-8'[^']*')?([^;]+)/i.exec(
    disposition ?? ""
  );
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      // Not encoded after all; the plain name is next.
    }
  }
  const plain = /filename=(?:"([^"]*)"|([^;]+))/i.exec(disposition ?? "");
  return (plain?.[1] ?? plain?.[2])?.trim() || null;
}

/** Name for a file, always with an ending the device can go by. */
export function fileName(file: {
  /** The `download` of the link. */
  wanted?: string | null;
  disposition?: string | null;
  url: string;
  type: string;
}): string {
  const last = /^https?:/.test(file.url)
    ? new URL(file.url).pathname.split("/").pop()
    : null;
  const hasEnding = (name: string) => /\.[a-z0-9]{2,5}$/i.test(name);
  const name =
    file.wanted?.trim() ||
    nameInHeader(file.disposition ?? null) ||
    (last && hasEnding(last) ? decodeURIComponent(last) : null) ||
    "Datei";
  const ending = ENDINGS[file.type.split(";")[0].trim().toLowerCase()];
  return hasEnding(name) || !ending ? name : `${name}.${ending}`;
}
