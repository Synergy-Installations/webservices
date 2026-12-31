/**
 * Own domains of a company: what can be typed, which DNS entries it needs
 * and how far it is, in words. Pure, also for the browser; the steps
 * themselves are in domainStore.ts.
 *
 * A domain counts only once the company has proven that it may change its
 * DNS (TXT entry). Until then it is a claim that keeps nobody else away.
 */
import {
  COMPANY_BASE_DOMAIN,
  companyAddress,
  isBelow,
  normalizeHost,
} from "../platform/companyRules";
import { readText } from "../platform/inputs";

export const PURPOSES = {
  website: {
    label: "Fragebögen",
    help: "Ihre Kunden füllen dort Fragebögen aus, ohne Anmeldung.",
  },
  dashboard: {
    label: "Dashboard",
    help: "Ihre Leute und Kunden melden sich dort an.",
  },
} as const;
export type Purpose = keyof typeof PURPOSES;
export type Purposes = Record<Purpose, boolean>;

export const MAX_DOMAINS = 5;

/** Second parts under which people get their domain: `firma.co.at`. */
const SHARED_ENDINGS = new Set([
  "co.at",
  "or.at",
  "gv.at",
  "ac.at",
  "co.uk",
  "org.uk",
  "com.tr",
  "com.pl",
  "com.br",
  "com.au",
  "co.za",
]);

/** „firma.at“ of „portal.firma.at“: what was bought. */
export function mainDomain(host: string): string {
  const parts = host.split(".");
  const isShared = SHARED_ENDINGS.has(parts.slice(-2).join("."));
  return parts.slice(isShared ? -3 : -2).join(".");
}

/**
 * The checked host, or a German sentence. Main domains are refused: their
 * website and often their e-mails would be gone.
 */
export function parseDomain(
  value: unknown
): { value: string } | { error: string } {
  const typed = readText(value)
    .replace(/^[a-z]+:\/\//i, "")
    .replace(/[/?#].*$/, "");
  if (!typed)
    return { error: "Bitte eine Adresse wie portal.firma.at eintragen." };
  const host = normalizeHost(toAscii(typed));
  const labels = host.split(".");
  if (
    !host ||
    labels.length < 2 ||
    labels.some(
      (label) =>
        label.length > 63 || label.startsWith("-") || label.endsWith("-")
    ) ||
    !/^([a-z]{2,}|xn--[a-z0-9-]+)$/.test(labels[labels.length - 1])
  ) {
    return {
      error:
        "Das ist keine richtige Adresse. Richtig ist zum Beispiel portal.firma.at.",
    };
  }
  const address = companyAddress(host);
  if (!address || "slug" in address || isBelow(host, COMPANY_BASE_DOMAIN)) {
    return { error: "Diese Adresse können wir nicht verwenden." };
  }
  if (mainDomain(host) === host || host === `www.${mainDomain(host)}`) {
    return {
      error: `Bitte nicht Ihre Hauptadresse: Unter ${host} steht meist schon Ihre Website. Nehmen Sie etwas davor, zum Beispiel portal.${mainDomain(host)}.`,
    };
  }
  return { value: host };
}

/** „büro.firma.at“ → „xn--bro-hoa.firma.at“ */
function toAscii(host: string): string {
  try {
    return new URL(`https://${host}`).hostname;
  } catch {
    return "";
  }
}

// --- DNS entries -----------------------------------------------------------

/** Where the proof stands: `_synergie.portal.firma.at`. */
export const proofHost = (host: string): string => `_synergie.${host}`;
export const proofValue = (token: string): string => `synergie-verify=${token}`;

/** What is known about a domain; stored as domainClaim.ts. */
export interface DomainFacts {
  host: string;
  purposes: Purposes;
  token: string;
  /** Where the domain has to point to; "" as long as nobody could say. */
  target: string;
  /** TXT entry the hosting asks for, if the domain is known there. */
  hostingProof: { host: string; value: string } | null;
  /** Entries of the login service, for the dashboard. */
  login: { host: string; value: string }[];
  /** Which steps were there at the last look. */
  done: {
    proof: boolean;
    pointing: boolean;
    hosting: boolean;
    login: boolean;
  };
  checkedAt: Date | string | null;
}

export interface DnsEntry {
  type: "TXT" | "CNAME";
  /** What the provider asks for: without the main domain at the end. */
  name: string;
  /** The same in full, for providers that want it like that. */
  fullName: string;
  value: string;
  /** What it is for, in one sentence. */
  why: string;
  isDone: boolean;
}

const shortName = (fullName: string, host: string): string => {
  const end = `.${mainDomain(host)}`;
  return fullName.endsWith(end) ? fullName.slice(0, -end.length) : fullName;
};

/** Exactly what has to be typed at the provider of the domain. */
export function dnsEntries(facts: DomainFacts): DnsEntry[] {
  const entry = (
    type: DnsEntry["type"],
    fullName: string,
    value: string,
    why: string,
    isDone: boolean
  ): DnsEntry => ({
    type,
    fullName,
    name: shortName(fullName, facts.host),
    value,
    why,
    isDone,
  });
  const { done, hostingProof } = facts;
  return [
    entry(
      "TXT",
      proofHost(facts.host),
      proofValue(facts.token),
      "Beweist, dass die Adresse Ihnen gehört.",
      done.proof
    ),
    ...(facts.target
      ? [
          entry(
            "CNAME",
            facts.host,
            facts.target,
            "Führt die Adresse zu uns.",
            done.pointing
          ),
        ]
      : []),
    ...(hostingProof
      ? [
          entry(
            "TXT",
            hostingProof.host,
            hostingProof.value,
            "Die Adresse war schon einmal bei unserem Anbieter eingetragen.",
            done.hosting
          ),
        ]
      : []),
    ...(facts.purposes.dashboard
      ? facts.login.map(({ host, value }) =>
          entry(
            "CNAME",
            host,
            value,
            "Für die Anmeldung unter Ihrer Adresse.",
            done.login
          )
        )
      : []),
  ];
}

// --- How far it is -----------------------------------------------------------

/** Which purposes work, given the steps that are done. */
export function readyPurposes(
  { purposes, done, login }: Pick<DomainFacts, "purposes" | "done" | "login">,
  mayHaveDashboard: boolean
): Purposes {
  const isReachable = done.proof && done.pointing && done.hosting;
  return {
    website: purposes.website && isReachable,
    dashboard:
      purposes.dashboard &&
      mayHaveDashboard &&
      isReachable &&
      login.length > 0 &&
      done.login,
  };
}

export type DomainStage = "new" | "waiting" | "active" | "broken";

export interface DomainStatus {
  stage: DomainStage;
  label: string;
  /** What it means and what to do now. */
  text: string;
}

/** The state of a domain in words. */
export function domainStatus(
  facts: DomainFacts,
  /** What is really switched on for the company (`Company.domains`). */
  active: Purposes
): DomainStatus {
  const { done, checkedAt } = facts;
  const isActive = active.website || active.dashboard;
  if (!checkedAt && !isActive) {
    return {
      stage: "new",
      label: "Noch nicht geprüft",
      text: "Tragen Sie die Einträge bei Ihrem Domain-Anbieter ein und klicken Sie danach auf „Prüfen“.",
    };
  }
  if (isActive && !(done.proof && done.pointing)) {
    return {
      stage: "broken",
      label: "Eintrag fehlt",
      text: "Die Adresse war eingerichtet, aber mindestens ein Eintrag ist nicht mehr da. Bitte tragen Sie ihn wieder ein.",
    };
  }
  const missing = dnsEntries(facts).filter((entry) => !entry.isDone).length;
  const isAllActive =
    (!facts.purposes.website || active.website) &&
    (!facts.purposes.dashboard || active.dashboard);
  if (isActive && isAllActive) {
    return {
      stage: "active",
      label: "Aktiv",
      text: "Die Adresse funktioniert. Bitte lassen Sie die Einträge bei Ihrem Anbieter stehen.",
    };
  }
  if (!missing) {
    return {
      stage: "waiting",
      label: "Wird eingerichtet",
      text: "Alle Einträge sind da. Die Einrichtung dauert noch ein paar Minuten, bitte dann noch einmal prüfen.",
    };
  }
  return {
    stage: "waiting",
    label: missing === 1 ? "Ein Eintrag fehlt" : `${missing} Einträge fehlen`,
    text: `${isActive ? "Ein Teil funktioniert schon. " : ""}Neue Einträge brauchen manchmal ein paar Stunden, selten bis zu zwei Tage. Sie müssen nicht warten: Prüfen Sie einfach später noch einmal.`,
  };
}
