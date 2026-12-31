/**
 * The way of an own domain from typing it to „Aktiv“, for the company of the
 * frame. Server only.
 *
 * In this order: the company proves with a TXT entry that it may change the
 * DNS; only then the domain goes to the hosting (and, for the dashboard, to
 * the login service, which costs money); only when everything points to us
 * it goes into `Company.domains`, where a domain exists once.
 */
import { randomBytes } from "node:crypto";
import { companyLimits } from "../billing/limits";
import { PLAN_HINT } from "../billing/planHint";
import CompanyModel, {
  type CompanyDomain,
  type CompanyInterface,
} from "../db/models/company";
import DomainClaim, {
  type DomainClaimInterface,
} from "../db/models/domainClaim";
import { dbConnect } from "../db/utils/mongodb";
import { addressSwitches, clearCompanyCache } from "../platform/companies";
import { currentCompanyId } from "../platform/companyContext";
import { isDocumentId } from "../platform/inputs";
import {
  dnsEntries,
  type DnsEntry,
  type DomainFacts,
  domainStatus,
  type DomainStatus,
  MAX_DOMAINS,
  proofHost,
  proofValue,
  PURPOSES,
  type Purpose,
  type Purposes,
  readyPurposes,
} from "./domains";
import {
  dns,
  type Dns,
  hosting,
  type Hosting,
  loginService,
  type LoginService,
  OutsideError,
  type OutsideProblem,
} from "./outside";

export interface DomainDeps {
  dns: Dns;
  hosting: Hosting;
  login: LoginService;
}

const outside = (): DomainDeps => ({
  dns,
  hosting: hosting(),
  login: loginService(),
});

/** What the settings page shows of a domain. */
export interface DomainView {
  id: string;
  host: string;
  purposes: Purposes;
  active: Purposes;
  status: DomainStatus;
  entries: DnsEntry[];
  checkedAt: string | null;
  /** More entries come once the proof is there. */
  hasMoreToCome: boolean;
}

const DOMAIN_ERRORS = {
  TAKEN:
    "Diese Adresse gehört schon zu einem anderen Bereich. Wenn sie Ihnen gehört, schreiben Sie bitte SYNERGIE.",
  ALREADY: "Diese Adresse steht schon in Ihrer Liste.",
  TOO_MANY: `Mehr als ${MAX_DOMAINS} eigene Adressen sind nicht möglich.`,
  NOT_IN_PLAN: `Eigene Adressen sind in Ihrem Paket nicht enthalten. ${PLAN_HINT}`,
  NO_DASHBOARD:
    "Das Dashboard unter eigener Adresse ist noch nicht freigeschaltet. Bitte schreiben Sie SYNERGIE.",
  NO_PURPOSE: "Bitte mindestens eines auswählen: Fragebögen oder Dashboard.",
} as const;
export type DomainError = keyof typeof DOMAIN_ERRORS;

const OUTSIDE_ERRORS: Record<OutsideProblem, string> = {
  NOT_SET_UP:
    "Eigene Adressen sind noch nicht ganz eingerichtet. Bitte schreiben Sie SYNERGIE.",
  TAKEN:
    "Diese Adresse wird schon für eine andere Website verwendet. Bitte dort zuerst entfernen.",
  REFUSED:
    "Diese Adresse wird nicht angenommen. Bitte prüfen Sie, ob sie richtig geschrieben ist.",
  UNREACHABLE:
    "Das Prüfen hat gerade nicht geklappt. Bitte versuchen Sie es gleich noch einmal.",
};

export const domainSentence = (error: DomainError): string =>
  DOMAIN_ERRORS[error];

/** The sentence for a problem outside; anything else is thrown on. */
function outsideSentence(error: unknown): string {
  if (!(error instanceof OutsideError)) throw error;
  console.error("DOMAIN_OUTSIDE", error.message);
  return OUTSIDE_ERRORS[error.problem];
}

const NONE: Purposes = { website: false, dashboard: false };

const factsOf = (claim: DomainClaimInterface): DomainFacts => ({
  host: claim.host,
  purposes: { ...NONE, ...claim.purposes },
  token: claim.token,
  target: claim.target ?? "",
  hostingProof: claim.hostingProof ?? null,
  login: claim.login ?? [],
  done: {
    proof: !!claim.done?.proof,
    pointing: !!claim.done?.pointing,
    hosting: !!claim.done?.hosting,
    login: !!claim.done?.login,
  },
  checkedAt: claim.checkedAt ?? null,
});

const activeOf = (
  host: string,
  domains: readonly CompanyDomain[]
): Purposes => {
  const has = (wanted: Purpose) =>
    domains.some(
      (domain) =>
        domain.host === host &&
        domain.purpose === wanted &&
        domain.state === "active"
    );
  return { website: has("website"), dashboard: has("dashboard") };
};

const ownDomains = async (): Promise<CompanyDomain[]> => {
  const doc = await CompanyModel.findById(
    currentCompanyId(),
    "domains"
  ).lean<CompanyInterface>();
  return doc?.domains ?? [];
};

const toView = (
  claim: DomainClaimInterface,
  domains: readonly CompanyDomain[]
): DomainView => {
  const facts = factsOf(claim);
  const active = activeOf(claim.host, domains);
  return {
    id: String(claim._id),
    host: claim.host,
    purposes: facts.purposes,
    active,
    status: domainStatus(facts, active),
    entries: dnsEntries(facts),
    checkedAt: facts.checkedAt && new Date(facts.checkedAt).toISOString(),
    hasMoreToCome: facts.purposes.dashboard && !facts.login.length,
  };
};

export async function listDomains(): Promise<DomainView[]> {
  await dbConnect();
  const [claims, domains] = await Promise.all([
    DomainClaim.find({}).sort({ createdAt: 1 }).lean<DomainClaimInterface[]>(),
    ownDomains(),
  ]);
  return claims.map((claim) => toView(claim, domains));
}

/** Does another company use this domain already? */
const isTaken = async (host: string): Promise<boolean> =>
  !!(await CompanyModel.exists({
    _id: { $ne: currentCompanyId() },
    "domains.host": host,
  }));

/**
 * Makes exactly these purposes of the domain count. False if another company
 * was faster: the index of the collection decides.
 */
async function setActive(host: string, purposes: Purposes): Promise<boolean> {
  const before = await ownDomains();
  const active = (Object.keys(PURPOSES) as Purpose[]).filter(
    (purpose) => purposes[purpose]
  );
  const domains: CompanyDomain[] = [
    ...before.filter((domain) => domain.host !== host),
    ...active.map((purpose) => ({ host, purpose, state: "active" as const })),
  ];
  try {
    await CompanyModel.updateOne(
      { _id: currentCompanyId() },
      { $set: { domains } }
    );
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 11000) return false;
    throw error;
  }
  clearCompanyCache();
  return true;
}

const mayHaveDashboard = async (): Promise<boolean> =>
  (await addressSwitches()).companyDashboardDomains;

async function purposeProblem(purposes: Purposes): Promise<DomainError | null> {
  if (!purposes.website && !purposes.dashboard) return "NO_PURPOSE";
  return purposes.dashboard && !(await mayHaveDashboard())
    ? "NO_DASHBOARD"
    : null;
}

/** Notes the claim and says which entries are needed; nothing is used yet. */
export async function addDomain(
  /** Checked by parseDomain(). */
  host: string,
  purposes: Purposes,
  createdBy: string,
  deps: DomainDeps = outside()
): Promise<{ id: string } | { error: string }> {
  await dbConnect();
  const refuse = (error: DomainError) => ({ error: domainSentence(error) });
  if (!(await companyLimits()).ownDomain) return refuse("NOT_IN_PLAN");
  const wrong = await purposeProblem(purposes);
  if (wrong) return refuse(wrong);
  if (await isTaken(host)) return refuse("TAKEN");
  const claims = await DomainClaim.find({}, "host").lean<{ host: string }[]>();
  if (claims.some((claim) => claim.host === host)) return refuse("ALREADY");
  if (claims.length >= MAX_DOMAINS) return refuse("TOO_MANY");

  let target = "";
  try {
    target = (await deps.hosting.look(host)).target;
  } catch (error) {
    const sentence = outsideSentence(error);
    // Without an answer the next look says where it has to point to.
    if ((error as OutsideError).problem !== "UNREACHABLE") {
      return { error: sentence };
    }
  }
  try {
    const claim = await DomainClaim.create({
      host,
      purposes,
      target,
      token: randomBytes(16).toString("hex"),
      createdBy,
    });
    return { id: String(claim._id) };
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 11000) {
      return refuse("ALREADY");
    }
    throw error;
  }
}

const findClaim = async (id: string): Promise<DomainClaimInterface | null> => {
  await dbConnect();
  return isDocumentId(id)
    ? DomainClaim.findById(id).lean<DomainClaimInterface>()
    : null;
};

export interface DomainCheck {
  view: DomainView;
  /** Before and after, for the Änderungsprotokoll. */
  before: Purposes;
  /** Why it did not get any further, if it was not a missing entry. */
  problem: string | null;
}

/** „Prüfen“: looks at every entry and goes as far as it can. */
export async function checkDomain(
  id: string,
  deps: DomainDeps = outside(),
  now = new Date()
): Promise<DomainCheck | null> {
  const claim = await findClaim(id);
  if (!claim) return null;
  const { host } = claim;
  const before = activeOf(host, await ownDomains());
  const facts = factsOf(claim);
  let { isAdded, loginId } = claim;
  let problem: string | null = null;
  let isForeign = false;

  try {
    const found = await deps.dns.txt(proofHost(host));
    facts.done.proof = found.some(
      (entry) => entry.trim() === proofValue(facts.token)
    );
    const { target, isPointing } = await deps.hosting.look(host);
    if (target) facts.target = target;
    facts.done.pointing =
      isPointing ||
      (!!facts.target && (await deps.dns.cname(host)).includes(facts.target));

    if (facts.done.proof) {
      isForeign = await isTaken(host);
      if (!isForeign) {
        let state = await deps.hosting.add(host);
        isAdded = true;
        if (!state.isVerified) state = await deps.hosting.verify(host);
        facts.done.hosting = state.isVerified;
        if (state.proof) facts.hostingProof = state.proof;

        if (facts.purposes.dashboard && (await mayHaveDashboard())) {
          if (!loginId || !facts.login.length) {
            const login = await deps.login.add(host);
            loginId = login.id;
            facts.login = login.entries;
          }
          const isThere = await Promise.all(
            facts.login.map(async (entry) =>
              (await deps.dns.cname(entry.host)).includes(entry.value)
            )
          );
          facts.done.login = isThere.length > 0 && isThere.every(Boolean);
        }
      }
    }
  } catch (error) {
    problem = outsideSentence(error);
  }

  const { done, target, hostingProof, login } = facts;
  facts.checkedAt = now;
  await DomainClaim.updateOne(
    { _id: claim._id },
    {
      $set: {
        done,
        target,
        hostingProof,
        login,
        loginId: loginId ?? null,
        isAdded: !!isAdded,
        checkedAt: now,
      },
    }
  );

  // What works stays: an entry that is not seen for a moment, or a service
  // that does not answer, takes nobody's address away.
  const ready = readyPurposes(facts, await mayHaveDashboard());
  const next: Purposes = {
    website: facts.purposes.website && (before.website || ready.website),
    dashboard:
      facts.purposes.dashboard && (before.dashboard || ready.dashboard),
  };
  if (isForeign || !(await setActive(host, next))) {
    problem = domainSentence("TAKEN");
  }
  const saved = (await findClaim(id)) ?? claim;
  return { view: toView(saved, await ownDomains()), before, problem };
}

/** For which of the two the domain is used. What is taken away ends at once. */
export async function changePurposes(
  id: string,
  purposes: Purposes,
  deps: DomainDeps = outside()
): Promise<{ before: Purposes; host: string } | { error: string } | null> {
  const claim = await findClaim(id);
  if (!claim) return null;
  const facts = factsOf(claim);
  const wrong = await purposeProblem(purposes);
  // An old choice may stay when only the other one changes.
  if (wrong && !(wrong === "NO_DASHBOARD" && facts.purposes.dashboard)) {
    return { error: domainSentence(wrong) };
  }
  const active = activeOf(claim.host, await ownDomains());
  await setActive(claim.host, {
    website: purposes.website && active.website,
    dashboard: purposes.dashboard && active.dashboard,
  });
  let { loginId } = claim;
  let { login } = facts;
  if (!purposes.dashboard && loginId) {
    try {
      await deps.login.remove(loginId);
      loginId = null;
      login = [];
    } catch (error) {
      // Kept, so that it can be taken away when the domain goes.
      outsideSentence(error);
    }
  }
  await DomainClaim.updateOne(
    { _id: claim._id },
    {
      $set: {
        purposes,
        login,
        loginId,
        "done.login": purposes.dashboard && facts.done.login,
      },
    }
  );
  return { before: facts.purposes, host: claim.host };
}

/**
 * Frees the domain: first here, then outside. If the hosting does not
 * answer, the entry stays and can be removed again; nobody gets there any
 * more in the meantime.
 */
export async function removeDomain(
  id: string,
  deps: DomainDeps = outside()
): Promise<{ host: string } | { error: string } | null> {
  const claim = await findClaim(id);
  if (!claim) return null;
  await setActive(claim.host, NONE);
  try {
    if (claim.loginId) await deps.login.remove(claim.loginId);
    // Somebody else proved it in the meantime: then it is theirs there.
    if (claim.isAdded && !(await isTaken(claim.host))) {
      await deps.hosting.remove(claim.host);
    }
  } catch (error) {
    const sentence = outsideSentence(error);
    if ((error as OutsideError).problem === "UNREACHABLE") {
      return { error: sentence };
    }
  }
  await DomainClaim.deleteOne({ _id: claim._id });
  return { host: claim.host };
}
