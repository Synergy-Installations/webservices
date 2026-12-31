/**
 * Rules about companies: names of their addresses, which one counts for a
 * request, and what still works in which state. Pure, also for the browser.
 * The database side is companies.ts and companyMembers.ts.
 */
import { normalizeEmailAddress } from "../auth/emailAddress";
import { isObject, readText } from "./inputs";
import { isOperatorId, OPERATOR_ID } from "./tenant";

/** "operator" is SYNERGIE itself and exists once. */
export const COMPANY_KINDS = ["operator", "subcontractor", "business"] as const;
export type CompanyKind = (typeof COMPANY_KINDS)[number];

/** Kinds that can be created, with their names. */
export const NEW_COMPANY_KINDS = {
  subcontractor: "Subfirma",
  business: "Geschäftskunde",
} as const satisfies Partial<Record<CompanyKind, string>>;
export type NewCompanyKind = keyof typeof NEW_COMPANY_KINDS;

/**
 * - "active": everything works;
 * - "readOnly": reading, exporting and paying;
 * - "closed": only admins, only exporting.
 */
export const COMPANY_STATES = ["active", "readOnly", "closed"] as const;
export type CompanyState = (typeof COMPANY_STATES)[number];

/** What everybody who works with a company may know about it. */
export interface CompanySummary {
  id: string;
  name: string;
  kind: CompanyKind;
  state: CompanyState;
}

/** There without anything in the database. */
export const OPERATOR_COMPANY: CompanySummary = {
  id: OPERATOR_ID,
  name: "SYNERGIE Montagen",
  kind: "operator",
  state: "active",
};

// --- Address -------------------------------------------------------------

/** Companies get `<slug>.synergie.cc`; `<slug>.localhost` while developing. */
export const COMPANY_BASE_DOMAIN = "synergie.cc";
const DEVELOPMENT_DOMAIN = "localhost";

/** Other addresses of the operator; never the own domain of a company. */
const OPERATOR_DOMAINS: readonly string[] = ["synergiemontagen.eco"];

export const isBelow = (host: string, domain: string): boolean =>
  host === domain || host.endsWith(`.${domain}`);

export const SLUG_LENGTH = { min: 3, max: 40 } as const;

/**
 * Never the address of a company: in use, needed later or easy to mistake
 * for the operator.
 */
const BLOCKED_SLUGS: ReadonlySet<string> = new Set([
  "www",
  "api",
  "app",
  "apps",
  "mail",
  "email",
  "smtp",
  "imap",
  "pop",
  "webmail",
  "autodiscover",
  "autoconfig",
  "admin",
  "administrator",
  "root",
  "operator",
  "betreiber",
  "synergie",
  "synergy",
  "synergiemontagen",
  "synergie-montagen",
  "office",
  "support",
  "hilfe",
  "help",
  "status",
  "login",
  "anmelden",
  "auth",
  "account",
  "accounts",
  "konto",
  "clerk",
  "clkmail",
  "dashboard",
  "billing",
  "rechnung",
  "rechnungen",
  "pay",
  "stripe",
  "files",
  "dateien",
  "cdn",
  "static",
  "assets",
  "upload",
  "uploads",
  "dev",
  "test",
  "staging",
  "preview",
  "demo",
  "blog",
  "shop",
  "docs",
  "localhost",
]);

/** The checked slug, or a German sentence about what is wrong. */
export function parseSlug(
  value: unknown
): { value: string } | { error: string } {
  const slug = readText(value).toLowerCase();
  if (!slug) return { error: "Bitte ein Kürzel eintragen." };
  if (slug.length < SLUG_LENGTH.min || slug.length > SLUG_LENGTH.max) {
    return {
      error: `Das Kürzel braucht ${SLUG_LENGTH.min} bis ${SLUG_LENGTH.max} Zeichen.`,
    };
  }
  // „xn--…“ writes other letters and could look like somebody else's name.
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    return {
      error:
        "Bitte nur Kleinbuchstaben ohne Umlaute, Ziffern und einzelne Bindestriche dazwischen.",
    };
  }
  if (BLOCKED_SLUGS.has(slug)) {
    return { error: "Dieses Kürzel ist vergeben. Bitte ein anderes wählen." };
  }
  return { value: slug };
}

/** A host without port and dot at the end; "" if it is none. */
export function normalizeHost(host: string | null | undefined): string {
  const name = (host ?? "")
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(name) && name.length <= 253
    ? name
    : "";
}

/**
 * What the address of a request says about the company: a slug, an own
 * domain, or nothing (the addresses of the operator, previews, IP numbers).
 */
export function companyAddress(
  host: string | null | undefined
): { slug: string } | { domain: string } | null {
  const name = normalizeHost(host);
  if (!name || /^[\d.]+$/.test(name)) return null;
  if (isBelow(name, "vercel.app")) return null;
  if (OPERATOR_DOMAINS.some((domain) => isBelow(name, domain))) return null;
  for (const base of [COMPANY_BASE_DOMAIN, DEVELOPMENT_DOMAIN]) {
    if (name === base) return null;
    if (name.endsWith(`.${base}`)) {
      const parsed = parseSlug(name.slice(0, -base.length - 1));
      return "value" in parsed ? { slug: parsed.value } : null;
    }
  }
  // A name without a dot is a computer in the same network.
  return name.includes(".") ? { domain: name } : null;
}

// --- Which company counts ------------------------------------------------

/** Sent by the dashboard: the company this tab is working in. */
export const COMPANY_HEADER = "x-company";
/** The last choice, also for links and downloads, which send no header. */
export const COMPANY_COOKIE = "firma";

export interface KnownMembership {
  companyId: string;
  state: CompanyState;
}

export type CompanyChoice =
  | {
      companyId: string;
      /** The address decides; the person cannot switch here. */
      byAddress: boolean;
    }
  | { refused: "COMPANY_NOT_MEMBER" };

/**
 * The company of a request to the dashboard that names no project. In this
 * order: address, header (each tab says where it is), cookie (the last
 * choice), first membership, the operator as a guest.
 *
 * Nothing that comes from outside gives access: header and cookie only pick
 * between companies the person belongs to, and the address only decides
 * where somebody without membership is a guest. A header that names another
 * company is refused instead of silently showing something else.
 */
export function chooseCompany(input: {
  /** Company of the host, already looked up. */
  addressCompanyId?: string | null;
  header?: string | null;
  cookie?: string | null;
  /** In the order of the list: the operator first. */
  memberships: readonly KnownMembership[];
  /** Is „Eigene Bereiche für Firmen“ switched on? */
  mayChoose: boolean;
}): CompanyChoice {
  const { memberships } = input;
  if (input.addressCompanyId) {
    return { companyId: input.addressCompanyId, byAddress: true };
  }
  const belongsTo = (id: string | null | undefined): id is string =>
    !!id && memberships.some((membership) => membership.companyId === id);
  const first =
    memberships.find((membership) => membership.state !== "closed") ??
    memberships[0];
  const standard = first?.companyId ?? OPERATOR_ID;

  if (input.header) {
    if (input.header === standard) {
      return { companyId: standard, byAddress: false };
    }
    return input.mayChoose && belongsTo(input.header)
      ? { companyId: input.header, byAddress: false }
      : { refused: "COMPANY_NOT_MEMBER" };
  }
  if (input.mayChoose && belongsTo(input.cookie)) {
    return { companyId: input.cookie, byAddress: false };
  }
  return { companyId: standard, byAddress: false };
}

// --- What works in which state -------------------------------------------

/** Exceptions a route may ask for; see api/dashboard/_company.ts. */
export interface StateRules {
  /** Changes something and works in "readOnly" all the same (paying). */
  inReadOnly?: true;
  /** Export: works in "closed" for the admins. */
  inClosed?: true;
  /** Works for everybody in every state (who am I, which companies). */
  always?: true;
  /**
   * Only people of the company change this, never somebody it let in for
   * help: people, addresses, the help itself.
   */
  ownOnly?: true;
}

export const COMPANY_REFUSALS = {
  COMPANY_NOT_MEMBER:
    "In diesen Bereich dürfen Sie nicht mehr. Bitte laden Sie die Seite neu.",
  COMPANY_SIGN_IN:
    "Diese Firma lässt Sie nur mit dem Firmenkonto hinein. Bitte melden Sie sich ab und damit wieder an.",
  COMPANY_READ_ONLY:
    "Dieser Bereich ist gerade nur zum Lesen. Ändern ist im Moment nicht möglich.",
  COMPANY_CLOSED:
    "Dieser Bereich ist geschlossen. Nur Administratoren können noch Daten herunterladen.",
} as const;
export type CompanyRefusal = keyof typeof COMPANY_REFUSALS;

/** Did the server refuse because of the company, not for lack of a right? */
export function isCompanyRefusal(
  /** Error of the store: `{ status, data }`. */
  error: unknown,
  code?: CompanyRefusal
): boolean {
  const data = isObject(error) ? error.data : null;
  const given = isObject(data) ? data.code : null;
  return (
    typeof given === "string" &&
    Object.prototype.hasOwnProperty.call(COMPANY_REFUSALS, given) &&
    (!code || given === code)
  );
}

/** Why this request does not work in this state; null if it does. */
export function stateRefusal(
  state: CompanyState,
  request: { changes: boolean; isAdmin: boolean },
  rules: StateRules = {}
): CompanyRefusal | null {
  if (state === "active" || rules.always) return null;
  if (state === "readOnly") {
    return request.changes && !rules.inReadOnly ? "COMPANY_READ_ONLY" : null;
  }
  return request.isAdmin && rules.inClosed ? null : "COMPANY_CLOSED";
}

/** Reading only, by the rules of HTTP. */
export const isReadingMethod = (method: string): boolean =>
  ["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());

// --- Creating ------------------------------------------------------------

export interface NewCompanyInput {
  name: string;
  kind: NewCompanyKind;
  slug: string;
  /** First admin; gets an invitation. */
  adminEmail: string;
}

export type NewCompanyErrors = Partial<Record<keyof NewCompanyInput, string>>;

const MAX_NAME_LENGTH = 120;

/** The checked input, or a German sentence for each field that is wrong. */
export function parseNewCompany(
  body: unknown
): { value: NewCompanyInput } | { errors: NewCompanyErrors } {
  const input = isObject(body) ? body : {};
  const errors: NewCompanyErrors = {};

  const name = readText(input.name).replace(/\s+/g, " ");
  if (!name) errors.name = "Bitte den Namen der Firma eintragen.";
  else if (name.length > MAX_NAME_LENGTH) {
    errors.name = `Bitte höchstens ${MAX_NAME_LENGTH} Zeichen.`;
  }

  const kind = readText(input.kind);
  if (!Object.prototype.hasOwnProperty.call(NEW_COMPANY_KINDS, kind)) {
    errors.kind = "Bitte Subfirma oder Geschäftskunde wählen.";
  }

  const slug = parseSlug(input.slug);
  if ("error" in slug) errors.slug = slug.error;

  const adminEmail = normalizeEmailAddress(input.adminEmail);
  if (!adminEmail) {
    errors.adminEmail = "Das ist keine richtige E-Mail-Adresse.";
  }

  return Object.keys(errors).length || "error" in slug || !adminEmail
    ? { errors }
    : {
        value: {
          name,
          kind: kind as NewCompanyKind,
          slug: slug.value,
          adminEmail,
        },
      };
}

/** The operator first, then by name. */
export const inListOrder = <T extends Pick<CompanySummary, "id" | "name">>(
  companies: readonly T[]
): T[] =>
  [...companies].sort(
    (a, b) =>
      Number(isOperatorId(b.id)) - Number(isOperatorId(a.id)) ||
      a.name.localeCompare(b.name, "de")
  );
