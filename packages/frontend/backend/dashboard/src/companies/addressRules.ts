/**
 * What opens under the address of a company: only signing in, its dashboard
 * and its questionnaires, never the website of the operator. Pure, also for
 * the middleware; the database side is addressStore.ts.
 */
import {
  COMPANY_BASE_DOMAIN,
  type CompanyState,
  companyAddress,
  normalizeHost,
  parseSlug,
  SLUG_LENGTH,
} from "../platform/companyRules";
import type { CompanyLook } from "./look";

/** An old `<slug>.synergie.cc` still leads to the new one for this long. */
export const FORMER_SLUG_DAYS = 90;

/** What is behind an address that may belong to a company. */
export type AddressInfo =
  /** Nothing to do with companies: as if there were none. */
  | { kind: "ignore" }
  /** Would be the address of a company, but there is none. */
  | { kind: "unknown" }
  /** A company, but its own address is switched off. */
  | { kind: "off" }
  /** Has another slug now. */
  | { kind: "moved"; slug: string }
  | CompanyAddressInfo;

export interface CompanyAddressInfo {
  kind: "company";
  id: string;
  name: string;
  look: CompanyLook;
  /** Signing in and working. */
  dashboard: boolean;
  /** Questionnaires, without a login. */
  website: boolean;
  /**
   * Not below synergie.cc: signing in happens at the operator, and Clerk
   * knows the domain as a „satellite“.
   */
  isOwnDomain: boolean;
  /** Where the dashboard is, if not here. */
  dashboardOrigin: string | null;
}

/** Set by the middleware for the pages, never taken from outside. */
export const ADDRESS_HEADER = "x-company-address";
/** The origin somebody may be sent back to after signing in. */
export const RETURN_HEADER = "x-return-origin";

export const slugHost = (slug: string): string =>
  `${slug}.${COMPANY_BASE_DOMAIN}`;

/** Which own addresses are switched on (platform/features/companies.ts). */
export interface AddressSwitches {
  companyAddresses: boolean;
  companyDashboardDomains: boolean;
}

/**
 * Where links to the dashboard of a company lead: its own domain, else its
 * address below synergie.cc. Null: it has none, or they are switched off.
 */
export function companyOrigin(
  company: {
    slug: string | null;
    domains: readonly { host: string; purpose: string; state: string }[];
  },
  isOn: AddressSwitches
): string | null {
  if (!isOn.companyAddresses) return null;
  const domain = isOn.companyDashboardDomains
    ? company.domains.find(
        ({ purpose, state }) => purpose === "dashboard" && state === "active"
      )
    : undefined;
  if (domain) return `https://${domain.host}`;
  return company.slug ? `https://${slugHost(company.slug)}` : null;
}

const LETTERS: Record<string, string> = {
  ä: "ae",
  ö: "oe",
  ü: "ue",
  ß: "ss",
};
const LEGAL_FORMS =
  /\b(gmbh|gesmbh|ges|mbh|co|kg|og|ag|eu|flexco|e u|m b h)\b/g;

/** „Holz Müller GmbH“ → "holz-mueller"; "" if nothing useful is left. */
export function suggestSlug(name: string): string {
  const words = name
    .toLowerCase()
    .replace(/[äöüß]/g, (letter) => LETTERS[letter])
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(LEGAL_FORMS, " ")
    .trim()
    .split(/\s+/);
  const slug = parseSlug(words.join("-").slice(0, SLUG_LENGTH.max));
  return "value" in slug ? slug.value : "";
}

/** A former slug that still leads somewhere. */
export interface FormerSlug {
  slug: string;
  until: Date;
}

/** The former slugs after another change, without those that ran out. */
export function nextFormerSlugs(
  before: readonly FormerSlug[],
  { from, to, now }: { from: string | null; to: string; now: Date }
): FormerSlug[] {
  const kept = before.filter(
    ({ slug, until }) => new Date(until) > now && slug !== to && slug !== from
  );
  return from && from !== to
    ? [
        ...kept,
        {
          slug: from,
          until: new Date(now.getTime() + FORMER_SLUG_DAYS * 86_400_000),
        },
      ]
    : kept;
}

/** First part of an address that opens without the website around it. */
const DASHBOARD_PAGES = ["dashboard", "sign-in", "sign-up"];
/** `/f/<firma>/<kürzel>`: questionnaires. */
const QUESTIONNAIRE_PAGES = ["f"];

export type AddressStep =
  /** Opens here. */
  | "open"
  /** To the first page of the dashboard. */
  | "dashboard"
  /** The dashboard of this company has another address. */
  | "elsewhere"
  | "missing";

/** Splits „/at-AT/dashboard/x“ into locale and first part. */
export function splitPath(
  path: string,
  locales: readonly string[]
): { locale: string | null; page: string } {
  const [first = "", second = ""] = path.split("/").slice(1);
  return locales.includes(first)
    ? { locale: first, page: second }
    : { locale: null, page: first };
}

/** What a page does under the address of a company. */
export function stepAt(
  info: Pick<CompanyAddressInfo, "dashboard" | "website" | "dashboardOrigin">,
  page: string
): AddressStep {
  if (page === "api") return "open";
  if (QUESTIONNAIRE_PAGES.includes(page)) {
    return info.website ? "open" : "missing";
  }
  if (info.dashboard) {
    return DASHBOARD_PAGES.includes(page) ? "open" : "dashboard";
  }
  return DASHBOARD_PAGES.includes(page) && info.dashboardOrigin
    ? "elsewhere"
    : "missing";
}

/**
 * Was this login made for a domain that is not ours, and is it now used
 * somewhere else? Whoever looks after the DNS of a domain could get hold of
 * the logins there; they must open nothing beyond it.
 */
export function isForeignLogin(
  /** `azp` of the token: the origin it was made for. */
  madeFor: string | null | undefined,
  host: string | null | undefined
): boolean {
  if (!madeFor) return false;
  let origin = "";
  try {
    origin = new URL(madeFor).hostname;
  } catch {
    // No address at all, so not the domain of a company.
    return false;
  }
  const address = companyAddress(origin);
  return (
    !!address &&
    "domain" in address &&
    normalizeHost(origin) !== normalizeHost(host)
  );
}

/** For the pages: written into and read from a header. */
export const writeAddress = (info: CompanyAddressInfo): string =>
  encodeURIComponent(JSON.stringify(info));

export function readAddress(
  header: string | null | undefined
): CompanyAddressInfo | null {
  if (!header) return null;
  try {
    const info = JSON.parse(decodeURIComponent(header)) as AddressInfo;
    return info.kind === "company" ? info : null;
  } catch {
    return null;
  }
}

/** In words, for lists. */
export const STATE_NAMES: Record<CompanyState, string> = {
  active: "Aktiv",
  readOnly: "Nur lesen",
  closed: "Geschlossen",
};
