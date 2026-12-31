/**
 * What a request under the address of a company leads to. Decides only,
 * without Clerk and without the network; the middleware does what it says.
 */
import {
  type CompanyAddressInfo,
  slugHost,
  splitPath,
  stepAt,
} from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import {
  COMPANY_BASE_DOMAIN,
  companyAddress,
  isBelow,
  normalizeHost,
} from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import locales, {
  defaultLocale,
} from "@com.synergy/frontend-shared-internationalization/variables";
import type { FoundAddress } from "./findAddress";

export interface PageRequest {
  /** „holz.synergie.cc“, while developing „holz.localhost:3000“. */
  host: string;
  protocol: "http" | "https";
  path: string;
  /** With the question mark, or "". */
  search: string;
}

export type Step =
  /** As on the website of the operator. */
  | { to: "site" }
  | { to: "page"; company: CompanyAddressInfo }
  | { to: "redirect"; url: string }
  | { to: "message"; message: "unknown" | "missing" | "unavailable" };

export const originOf = ({
  protocol,
  host,
}: Pick<PageRequest, "protocol" | "host">): string => `${protocol}://${host}`;

const isDeveloping = (host: string) =>
  isBelow(normalizeHost(host), "localhost");

/** The website of the operator, or `<slug>` below it. */
export function siblingOrigin(
  { host, protocol }: Pick<PageRequest, "protocol" | "host">,
  slug?: string
): string {
  if (!isDeveloping(host)) {
    return `https://${slug ? slugHost(slug) : COMPANY_BASE_DOMAIN}`;
  }
  const port = /:\d+$/.exec(host)?.[0] ?? "";
  return `${protocol}://${slug ? `${slug}.` : ""}localhost${port}`;
}

const isApi = (page: string) => page === "api";

export function nextStep(address: FoundAddress, request: PageRequest): Step {
  const { path, search } = request;
  const { locale, page } = splitPath(path, locales);
  const same = (origin: string): Step => ({
    to: "redirect",
    url: `${origin}${path}${search}`,
  });

  switch (address.kind) {
    case "ignore":
      return { to: "site" };
    case "unavailable":
      // Below synergie.cc the routes find the company themselves.
      return isApi(page) && "slug" in (companyAddress(request.host) ?? {})
        ? { to: "site" }
        : { to: "message", message: "unavailable" };
    case "unknown":
      return { to: "message", message: "unknown" };
    case "off":
      return isApi(page) ? { to: "site" } : same(siblingOrigin(request));
    case "moved":
      // A tab that is still open goes on working; pages move.
      return isApi(page)
        ? { to: "site" }
        : same(siblingOrigin(request, address.slug));
    case "company":
      break;
  }

  switch (stepAt(address, page)) {
    case "missing":
      return { to: "message", message: "missing" };
    case "elsewhere":
      return same(address.dashboardOrigin!);
    case "dashboard":
      return {
        to: "redirect",
        url: `${originOf(request)}${locale ? `/${locale}` : ""}/dashboard`,
      };
    case "open":
      break;
  }
  return address.isOwnDomain && (page === "sign-in" || page === "sign-up")
    ? { to: "redirect", url: signInAt(request, page, locale) }
    : { to: "page", company: address };
}

/**
 * Under an own domain nobody types a password: signing in happens on the
 * website of the operator, which sends people back. Whatever else stands in
 * the address goes along (the ticket of an invitation).
 */
function signInAt(
  request: PageRequest,
  page: "sign-in" | "sign-up",
  locale: string | null
): string {
  const url = new URL(
    `/${locale ?? defaultLocale}/${page}${request.search}`,
    siblingOrigin(request)
  );
  const own = originOf(request);
  const wanted = url.searchParams.get("redirect_url") ?? "";
  url.searchParams.set(
    "redirect_url",
    wanted.startsWith(`${own}/`)
      ? wanted
      : `${own}/${locale ?? defaultLocale}/dashboard`
  );
  return url.toString();
}

/**
 * At the sign-in of the operator: hosts somebody wants to be sent back to.
 * Whether that is allowed is asked afterwards.
 */
export function wantedReturnHosts(path: string, search: string): string[] {
  const { page } = splitPath(path, locales);
  if (page !== "sign-in" && page !== "sign-up") return [];
  const hosts = new Set<string>();
  new URLSearchParams(search).forEach((value, key) => {
    if (!key.endsWith("redirect_url")) return;
    try {
      const { protocol, host } = new URL(value);
      const address = companyAddress(host);
      if (protocol === "https:" && address && "domain" in address) {
        hosts.add(host);
      }
    } catch {
      // A path of this website.
    }
  });
  return Array.from(hosts).slice(0, 2);
}

const MESSAGES = {
  unknown: {
    status: 404,
    title: "Diese Adresse gibt es nicht",
    text: "Bitte prüfen Sie, ob sie richtig geschrieben ist, oder fragen Sie die Firma, die sie Ihnen gegeben hat.",
  },
  missing: {
    status: 404,
    title: "Hier ist nichts",
    text: "Unter dieser Adresse gibt es keine Seite. Bitte öffnen Sie den ganzen Link, den Sie bekommen haben.",
  },
  unavailable: {
    status: 503,
    title: "Gerade nicht erreichbar",
    text: "Bitte versuchen Sie es in einer Minute noch einmal.",
  },
} as const;

/** A page that needs nothing: it also has to work when nothing else does. */
export function messagePage(
  message: keyof typeof MESSAGES,
  path: string
): Response {
  const { status, title, text } = MESSAGES[message];
  const headers = {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
    ...(status === 503 ? { "Retry-After": "60" } : {}),
  };
  if (isApi(splitPath(path, locales).page)) {
    return Response.json({ success: false, error: title }, { status, headers });
  }
  return new Response(
    `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #f9fafb; color: #111827; font: 16px/1.5 system-ui, sans-serif; }
main { max-width: 28rem; padding: 1.5rem; text-align: center; }
h1 { font-size: 1.25rem; }
p { color: #374151; }
</style>
</head>
<body><main><h1>${title}</h1><p>${text}</p></main></body>
</html>`,
    {
      status,
      headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
    }
  );
}
