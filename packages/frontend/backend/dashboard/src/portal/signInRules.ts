/**
 * „Anmelden mit dem Firmenkonto“ (single sign-on): what an admin sets up, and
 * how far it is. Pure.
 *
 * The company proves with a DNS entry that the domain of its e-mail addresses
 * is its own. Then the login service (Clerk) gets a SAML connection for it.
 * Rights stay here: the login only says who somebody is.
 */
import { RIGHTS_TEMPLATES } from "../auth/rightsTemplates";
import { proofHost, proofValue } from "../companies/domains";
import { isDocumentId, isObject, readText } from "../platform/inputs";

/** The kinds of connection at Clerk. */
export const SIGN_IN_PROVIDERS = {
  microsoft: { name: "Microsoft (Entra ID)", slug: "saml_microsoft" },
  google: { name: "Google Workspace", slug: "saml_google" },
  okta: { name: "Okta", slug: "saml_okta" },
  other: { name: "Ein anderer Anbieter (SAML)", slug: "saml_custom" },
} as const;
export type SignInProvider = keyof typeof SIGN_IN_PROVIDERS;

/** What somebody may do who comes by themselves. Never everything. */
export const NEWCOMER_ROLES = ["installer", "office"] as const;
export type NewcomerRole = (typeof NEWCOMER_ROLES)[number];
export const newcomerRights = (role: NewcomerRole): string[] => [
  ...RIGHTS_TEMPLATES[role].rights,
];

/** Stored in the company; everything else about it is at Clerk. */
export interface CompanySignIn {
  /** Behind the @ of the e-mail addresses, „firma.at“. */
  domain: string;
  token: string;
  /** When the DNS entry was there. */
  provenAt: Date | null;
  provider: SignInProvider | null;
  connectionId: string | null;
  /** What the provider of the company asks for. */
  acsUrl: string;
  entityId: string;
  /** Where the provider describes itself; "" if they sent a file. */
  metadataUrl: string;
  hasMetadata: boolean;
  isActive: boolean;
  role: NewcomerRole;
  /** Members come in with the account of the company only. */
  only: boolean;
  /** Admins that may come in another way all the same, Mongo `User._id`. */
  emergencyIds: unknown[];
}

export const SIGN_IN_STAGES = [
  "domain",
  "proof",
  "provider",
  "metadata",
  "ready",
  "active",
] as const;
export type SignInStage = (typeof SIGN_IN_STAGES)[number];

export function signInStage(
  signIn: Pick<
    CompanySignIn,
    "domain" | "provenAt" | "connectionId" | "hasMetadata" | "isActive"
  > | null
): SignInStage {
  if (!signIn?.domain) return "domain";
  if (!signIn.provenAt) return "proof";
  if (!signIn.connectionId) return "provider";
  if (signIn.isActive) return "active";
  return signIn.hasMetadata ? "ready" : "metadata";
}

/** The entry that proves whose domain it is. */
export const signInProof = ({
  domain,
  token,
}: Pick<CompanySignIn, "domain" | "token">) => ({
  name: proofHost(domain),
  value: proofValue(token),
});

type Read<T> = { value: T } | { error: string };

/** Nobody can prove these, so one says so at once. */
const EVERYBODYS_MAIL =
  /^((gmail|googlemail|icloud|me|yahoo|aol|proton|protonmail|web|chello|aon|a1|drei|kabsi|liwest)\.(com|at|de|me|net)|(gmx|outlook|hotmail|live|yahoo|t-online)\.[a-z.]+)$/;

/** „@Firma.at“ → „firma.at“ */
export function parseMailDomain(value: unknown): Read<string> {
  const typed = readText(value).toLowerCase().replace(/^.*@/, "");
  let domain = "";
  try {
    domain = typed && new URL(`https://${typed}`).hostname;
  } catch {
    // Says so below.
  }
  if (
    domain !== typed.replace(/\/$/, "") &&
    !domain.startsWith("xn--") &&
    !domain.includes(".xn--")
  ) {
    domain = "";
  }
  const isDomain =
    /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,}|xn--[a-z0-9-]+)$/.test(
      domain
    ) && domain.length <= 253;
  if (EVERYBODYS_MAIL.test(domain)) {
    return {
      error:
        "Diese Domain gehört einem E-Mail-Anbieter. Es geht nur mit einer eigenen Domain Ihrer Firma.",
    };
  }
  return isDomain
    ? { value: domain }
    : {
        error: "Bitte so wie in Ihren E-Mail-Adressen, zum Beispiel firma.at.",
      };
}

const MAX_METADATA = 200_000;
/** The address, or the file some providers give instead (Google). */
export type Metadata = { metadataUrl: string } | { metadata: string };

/**
 * `{ metadataUrl }` or `{ metadata }`: how the provider describes itself.
 * Read by Clerk, never by us.
 */
export function parseMetadata(body: unknown): Read<Metadata> {
  const input = isObject(body) ? body : {};
  if (typeof input.metadata === "string" && input.metadata) {
    const metadata = input.metadata.trim();
    return metadata.length <= MAX_METADATA &&
      metadata.startsWith("<") &&
      metadata.includes("EntityDescriptor")
      ? { value: { metadata } }
      : { error: "Das ist nicht die Metadaten-Datei Ihres Anbieters." };
  }
  const typed = readText(input.metadataUrl);
  try {
    const url = new URL(typed);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.hostname.includes(".") &&
      typed.length <= 1_000
    ) {
      return { value: { metadataUrl: url.href } };
    }
  } catch {
    // Says so below.
  }
  return {
    error: "Bitte die ganze Adresse einfügen. Sie beginnt mit https://",
  };
}

export const isSignInProvider = (value: unknown): value is SignInProvider =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(SIGN_IN_PROVIDERS, value);

export interface SignInRulesInput {
  role: NewcomerRole;
  only: boolean;
  emergencyIds: string[];
}

/** `{ role, only, emergencyIds }` */
export function parseSignInRules(
  body: unknown,
  /** Mongo `User._id` of everybody with all rights. */
  adminIds: readonly string[]
): { value: SignInRulesInput } | { errors: Record<string, string> } {
  const input = isObject(body) ? body : {};
  const role = NEWCOMER_ROLES.find((known) => known === input.role);
  const only = input.only === true;
  const emergencyIds = Array.isArray(input.emergencyIds)
    ? Array.from(new Set(input.emergencyIds.filter(isDocumentId)))
    : [];
  if (!role)
    return { errors: { role: "Bitte wählen, was neue Leute dürfen." } };
  if (only && !emergencyIds.length) {
    return {
      errors: {
        emergencyIds:
          "Bitte mindestens eine Person wählen. Sonst kommt niemand hinein, wenn das Firmenkonto einmal nicht geht.",
      },
    };
  }
  if (emergencyIds.some((id) => !adminIds.includes(id))) {
    return {
      errors: {
        emergencyIds: "Den Notzugang kann nur haben, wer alle Rechte hat.",
      },
    };
  }
  return { value: { role, only, emergencyIds } };
}

/** An account of a company at Clerk, whatever kind of connection it is. */
export interface CompanyAccount {
  connectionId: string | null;
  domain: string | null;
  isActive: boolean;
}

/** Did the person sign in through this company, not only by e-mail? */
export const isAccountOf = (
  {
    connectionId,
    domain,
    provenAt,
  }: Pick<CompanySignIn, "connectionId" | "domain" | "provenAt">,
  accounts: readonly CompanyAccount[]
): boolean =>
  accounts.some(
    (account) =>
      account.isActive &&
      ((!!connectionId && account.connectionId === connectionId) ||
        // Set up by SYNERGIE at Clerk, not here.
        (!!provenAt && !!domain && account.domain === domain))
  );

/** What the card „Anmeldung“ shows. */
export interface SignInView {
  isInPlan: boolean;
  stage: SignInStage;
  domain: string;
  /** The TXT entry that proves whose domain it is. */
  entry: { name: string; value: string } | null;
  provider: SignInProvider | null;
  acsUrl: string;
  entityId: string;
  metadataUrl: string;
  role: NewcomerRole;
  only: boolean;
  emergencyIds: string[];
  admins: {
    id: string;
    name: string;
    /** Clerk sends this address to the provider of the company. */
    hasCompanyAddress: boolean;
  }[];
  /** How many came with the account of the company at least once. */
  viaCompany: number;
  others: { id: string; name: string }[];
}
