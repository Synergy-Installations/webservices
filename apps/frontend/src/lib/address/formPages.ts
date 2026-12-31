/**
 * Own questionnaires in the middleware. Their pages and routes go neither
 * through Clerk nor through the choice of language: nobody signs in there,
 * and inside another website they must not set a cookie.
 */
import { type NextRequest, NextResponse } from "next/server";
import {
  ADDRESS_HEADER,
  RETURN_HEADER,
} from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import {
  EMBED_PATH,
  embedPath,
  FORM_API,
  FORM_HEADER,
  FORM_PATH,
  formPath,
  framePolicy,
} from "@com.synergy/frontend-backend-dashboard/forms/embed";
import {
  type FormLanguage,
  isFormLanguage,
} from "@com.synergy/frontend-backend-dashboard/forms/texts";
import locales, {
  defaultLocale,
} from "@com.synergy/frontend-shared-internationalization/variables";

const KEPT_MS = 60_000;
const MAX_ENTRIES = 500;
const TIMEOUT_MS = 4_000;

export type FormRequest =
  /** Also the logo, which stands on the page. */
  | { kind: "route" }
  | { kind: "page"; company: string; slug: string; isEmbedded: boolean };

const NAME = /^[a-z0-9-]{1,64}$/i;

export function formRequest(path: string): FormRequest | null {
  const parts = path.split("/").filter(Boolean);
  if (locales.includes(parts[0])) parts.shift();
  const [first, second, third, last, ...more] = parts;
  if (first === "api") {
    return second === "forms" || second === "company-logo"
      ? { kind: "route" }
      : null;
  }
  if (first !== FORM_PATH || more.length) return null;
  if (!NAME.test(second ?? "") || !NAME.test(third ?? "")) return null;
  if (last !== undefined && last !== EMBED_PATH) return null;
  return {
    kind: "page",
    company: second,
    slug: third.toLowerCase(),
    isEmbedded: last === EMBED_PATH,
  };
}

interface Frame {
  origins: string[];
  language: FormLanguage;
}

const kept = new Map<string, { frame: Frame; at: number }>();
/** For tests. */
export const forgetFrames = () => kept.clear();

/** Without an answer it stands nowhere but on its own page. */
async function findFrame(
  { company, slug }: { company: string; slug: string },
  req: NextRequest
): Promise<Frame> {
  const url = new URL(
    `${FORM_API}/${company}/${slug}/frame`,
    req.nextUrl.origin
  );
  const known = kept.get(url.href);
  if (known && Date.now() - known.at < KEPT_MS) return known.frame;
  try {
    const response = await fetch(url, {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const { data } = (await response.json()) as { data?: Partial<Frame> };
    const frame: Frame = {
      origins: Array.isArray(data?.origins) ? data.origins : [],
      language: isFormLanguage(data?.language) ? data.language : "de",
    };
    if (kept.size >= MAX_ENTRIES) kept.clear();
    kept.set(url.href, { frame, at: Date.now() });
    return frame;
  } catch (error) {
    console.error("FORM_FRAME_LOOK_UP_FAILED", error);
    return known?.frame ?? { origins: [], language: "de" };
  }
}

export async function answerForm(
  req: NextRequest,
  form: FormRequest
): Promise<NextResponse> {
  if (form.kind === "route") {
    const { pathname } = req.nextUrl;
    if (locales.includes(pathname.split("/")[1])) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = `/${defaultLocale}${pathname}`;
    return NextResponse.rewrite(url);
  }
  const { company, slug, isEmbedded } = form;
  const { origins, language } = await findFrame(form, req);
  const headers = new Headers(req.headers);
  headers.delete(ADDRESS_HEADER);
  headers.delete(RETURN_HEADER);
  headers.set(FORM_HEADER, language);
  const url = req.nextUrl.clone();
  url.pathname = `/${defaultLocale}${(isEmbedded ? embedPath : formPath)(company, slug)}`;
  const response = NextResponse.rewrite(url, { request: { headers } });
  // The company decides itself who gets the link; nothing for Google.
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  if (isEmbedded) {
    response.headers.set("Content-Security-Policy", framePolicy(origins));
  }
  return response;
}
