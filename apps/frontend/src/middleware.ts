import createMiddleware from "next-intl/middleware";
import { routing } from "@com.synergy/frontend-shared-internationalization/routing";
import locales from "@com.synergy/frontend-shared-internationalization/variables";
import {
  clerkMiddleware,
  type ClerkMiddlewareAuth,
} from "@clerk/nextjs/server";
import {
  ADDRESS_HEADER,
  type CompanyAddressInfo,
  isForeignLogin,
  RETURN_HEADER,
  writeAddress,
} from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import {
  FORM_HEADER,
  NO_FRAMES,
} from "@com.synergy/frontend-backend-dashboard/forms/embed";
import { type NextFetchEvent, NextRequest, NextResponse } from "next/server";
import {
  messagePage,
  nextStep,
  originOf,
  type PageRequest,
  siblingOrigin,
  wantedReturnHosts,
} from "./lib/address/companyPages";
import { answerForm, formRequest } from "./lib/address/formPages";
import { findAddress, isAddressLookUp } from "./lib/address/findAddress";
import { contentPolicy, setContentPolicy } from "./lib/contentPolicy";

const intlMiddleware = createMiddleware(routing);

// Matches localized dashboard *pages* (e.g. `/at-AT/dashboard/...`) so they can
// be protected by Clerk. The `(?!api\/)` lookahead prevents this from also
// matching the `/api/dashboard/...` route handlers, which manage their own auth
// (some, like the public funnel submit, are intentionally unauthenticated).
const isDashboardRoute = (pathname: string) =>
  /^\/(?!api\/)[^/]+\/dashboard/.test(pathname);

const hasLocalePrefix = (pathname: string) =>
  locales.some(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`)
  );

// Our German locale uses the non-standard slug `at-AT` (language subtag `at`),
// not the BCP-47 German tag `de`. next-intl resolves the locale by matching the
// `Accept-Language` header against our locales *by language subtag*, so a German
// preference (`de`) never matches `at-AT`. Browsers like Firefox send German with
// an English fallback (e.g. `de,en-US;q=0.7,en;q=0.3`); the matcher skips the
// unmatched German entry and lands on `en`, sending German visitors to the English
// site. (Chrome's German build omits the English fallback, so it instead falls
// through to our default locale and happens to work.) Rewrite German primary
// subtags to `at-AT` so they match our locale, while preserving the browser's
// preference order so users who genuinely prefer English still get `en`.
const mapGermanToLocale = (acceptLanguage: string) =>
  acceptLanguage
    .split(",")
    .map((entry) => {
      const [tag, ...params] = entry.split(";");
      const isGerman = tag.trim().split("-")[0].toLowerCase() === "de";
      return [isGerman ? "at-AT" : tag.trim(), ...params].join(";");
    })
    .join(",");

const withNormalizedLocale = (req: NextRequest): NextRequest => {
  const acceptLanguage = req.headers.get("accept-language");
  if (!acceptLanguage) return req;

  const normalized = mapGermanToLocale(acceptLanguage);
  if (normalized === acceptLanguage) return req;

  const headers = new Headers(req.headers);
  headers.set("accept-language", normalized);
  return new NextRequest(req, { headers });
};

/** What every page and route goes through, whatever its address. */
const open = async (auth: ClerkMiddlewareAuth, req: NextRequest) => {
  // A login that was made under the domain of a company counts only there.
  const { sessionClaims } = await auth();
  if (isForeignLogin(sessionClaims?.azp, req.headers.get("host"))) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }
  if (isDashboardRoute(req.nextUrl.pathname)) await auth.protect();

  // Only the locale-less initial navigation triggers `Accept-Language`-based
  // detection, so we only normalize the header there (avoids cloning requests
  // that already carry a locale prefix, e.g. API routes with bodies).
  const request = hasLocalePrefix(req.nextUrl.pathname)
    ? req
    : withNormalizedLocale(req);

  return intlMiddleware(request);
};

const site = clerkMiddleware(open, { debug: false });

/**
 * Clerk under the address of a company. `<slug>.synergie.cc` shares the
 * logins of the website; an own domain is a „satellite“: signing in happens
 * on the website. Only logins made for one of these addresses count.
 */
const underCompany = (
  { isOwnDomain, dashboard }: CompanyAddressInfo,
  page: PageRequest
) => {
  const own = originOf(page);
  const website = siblingOrigin(page);
  return clerkMiddleware(open, {
    authorizedParties: isOwnDomain ? [own] : [own, website],
    ...(isOwnDomain && dashboard
      ? {
          isSatellite: true,
          domain: page.host,
          signInUrl: `${website}/at-AT/sign-in`,
          signUpUrl: `${website}/at-AT/sign-up`,
        }
      : {}),
  });
};

const isApiPath = (path: string) => /^\/(?:[^/]+\/)?api\//.test(path);

/**
 * Tells the pages what the middleware found out. Whatever a visitor sends
 * under these names is dropped. Routes do not read them, so their requests,
 * which may have a large body, are not copied.
 */
const withFindings = (
  req: NextRequest,
  findings: Record<string, string> = {}
): NextRequest => {
  const isUntouched =
    !Object.keys(findings).length &&
    !req.headers.has(ADDRESS_HEADER) &&
    !req.headers.has(FORM_HEADER) &&
    !req.headers.has(RETURN_HEADER);
  if (isUntouched || isApiPath(req.nextUrl.pathname)) return req;
  const headers = new Headers(req.headers);
  headers.delete(ADDRESS_HEADER);
  headers.delete(RETURN_HEADER);
  headers.delete(FORM_HEADER);
  for (const [name, value] of Object.entries(findings)) {
    headers.set(name, value);
  }
  return new NextRequest(req, { headers });
};

/** The own domain of a company to go back to after signing in here. */
const returnOrigin = async (
  req: NextRequest
): Promise<Record<string, string>> => {
  const { pathname, search } = req.nextUrl;
  for (const host of wantedReturnHosts(pathname, search)) {
    const address = await findAddress(host, req);
    if (address.kind === "company" && address.dashboard) {
      return { [RETURN_HEADER]: `https://${host}` };
    }
  }
  return {};
};

/** Each of these may be missing; Next needs their full names in the code. */
const policyFor = (req: NextRequest): string =>
  contentPolicy({
    host: req.headers.get("host") ?? req.nextUrl.host,
    clerkKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    origins: {
      upload: process.env.BUNNY_UPLOAD_ENDPOINT,
      files: [
        process.env.BUNNY_PULL_HOSTNAME,
        process.env.BUNNY_PRIVATE_HOSTNAME,
      ],
      consent: process.env.NEXT_PUBLIC_C15T_URL,
    },
    isDevelopment: process.env.NODE_ENV === "development",
    isPreview: process.env.VERCEL_ENV === "preview",
  });

/**
 * No page may be shown inside another website, neither the sign-in nor the
 * dashboard. Only the slim version of a questionnaire says where it may.
 * What a page may load itself is in lib/contentPolicy.ts.
 */
export default async function middleware(
  req: NextRequest,
  event: NextFetchEvent
) {
  const response = await answer(req, event);
  if (!response) return response;
  const { headers } = response;
  const frames = headers.get("Content-Security-Policy");
  if (!frames) headers.set("X-Frame-Options", "SAMEORIGIN");
  setContentPolicy(
    headers,
    frames ?? NO_FRAMES,
    isApiPath(req.nextUrl.pathname) ? null : policyFor(req),
    process.env.CSP_ENFORCE === "true"
  );
  return response;
}

async function answer(req: NextRequest, event: NextFetchEvent) {
  const { pathname, search, protocol } = req.nextUrl;
  if (isAddressLookUp(pathname)) return NextResponse.next();
  const host = req.headers.get("host") ?? req.nextUrl.host;
  const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  const page: PageRequest = {
    host,
    protocol: (forwarded ?? protocol).startsWith("https") ? "https" : "http",
    path: pathname,
    search,
  };

  const step = nextStep(await findAddress(host, req), page);
  const form = formRequest(pathname);
  if (form && (step.to === "site" || step.to === "page")) {
    return answerForm(req, form);
  }
  switch (step.to) {
    case "site":
      return site(withFindings(req, await returnOrigin(req)), event);
    case "message":
      return messagePage(step.message, pathname);
    case "redirect":
      return NextResponse.redirect(step.url, 307);
    case "page": {
      const response = await underCompany(step.company, page)(
        withFindings(req, { [ADDRESS_HEADER]: writeAddress(step.company) }),
        event
      );
      // A company decides itself who gets the link; nothing for Google.
      response?.headers.set("X-Robots-Tag", "noindex, nofollow");
      return response;
    }
  }
}

export const config = {
  matcher: [
    // Exclude sitemap.xml from middleware to prevent locale redirect, and
    // .well-known: phones ask there whether links may open in the app.
    "/((?!_next|\\.well-known/|sitemap\\.xml|robots\\.txt|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
