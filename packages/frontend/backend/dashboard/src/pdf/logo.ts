import { isCompanyLogo } from "../platform/company";

/** Larger is no logo. */
const MAX_BYTES = 500_000;

/**
 * The logo as part of the page. It lies in `public/`, which a function on
 * Vercel only reaches through its own address (`req.nextUrl.origin`). Only
 * the logos of the settings page are loaded, never another address. Null if
 * there is none or it does not come: then the PDF shows the name.
 */
export async function loadLogo(
  path: string,
  origin: string,
  load: typeof fetch = fetch
): Promise<string | null> {
  if (!path || !isCompanyLogo(path)) return null;
  try {
    const response = await load(new URL(path, origin), {
      signal: AbortSignal.timeout(5_000),
      redirect: "error",
    });
    const type = (response.headers.get("content-type") ?? "").split(";")[0];
    if (!response.ok || !/^image\/(svg\+xml|png|jpeg)$/.test(type)) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_BYTES) return null;
    return `data:${type};base64,${bytes.toString("base64")}`;
  } catch (error) {
    console.error("LOGO_NOT_LOADED", error);
    return null;
  }
}
