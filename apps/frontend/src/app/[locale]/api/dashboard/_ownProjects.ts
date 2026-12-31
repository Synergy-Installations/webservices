import {
  type AccessContext,
  deriveAccess,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  findCompanies,
  openCompanyIds,
} from "@com.synergy/frontend-backend-dashboard/platform/companies";
import {
  acrossCompanies,
  currentCompanyId,
  isAtOwnAddress,
  isConfined,
  runAsCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { companiesByAccount } from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import type { CompanySummary } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import {
  isOperatorId,
  OPERATOR_ID,
} from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { companyIdentity } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import Submit, {
  type ProjectCompanyView,
} from "@com.synergy/frontend-backend-dashboard/submit";
import { readableSubmitsFilter } from "./_readableSubmits";

/** Whose project it is, for lists that show several. */
export type ProjectCompany = Pick<CompanySummary, "id" | "name">;

/**
 * Own lists („Alle Anfragen“, unread messages, own steps) also show what the
 * person takes part in at other companies: as a participant with „Lesen“ or
 * as the customer with the confirmed e-mail address.
 *
 * `work` runs once in each of these companies, as a guest: no right the
 * person has anywhere counts there, not even one in that company. Whoever
 * wants to work with those switches to it.
 */
export async function inOtherCompanies<T>(
  ctx: AccessContext,
  /** Verified addresses only. */
  getEmailAddresses: () => Promise<string[]>,
  work: (guest: AccessContext) => Promise<T>
): Promise<{ company: ProjectCompany; result: T }[]> {
  const companies = await companiesWithOwnProjects(ctx, getEmailAddresses);
  return Promise.all(
    companies.map(async (company) => ({
      company: { id: company.id, name: company.name },
      result: await runAsCompany(company.id, () => work(asGuest(ctx, company))),
    }))
  );
}

const asGuest = (ctx: AccessContext, company: CompanySummary): AccessContext =>
  deriveAccess({
    userId: ctx.userId,
    dbUserId: ctx.dbUserId,
    accessRights: [],
    company,
  });

/** Every other company with a project the person takes part in. */
export async function companiesWithOwnProjects(
  ctx: AccessContext,
  /** Verified addresses only. */
  getEmailAddresses: () => Promise<string[]>
): Promise<CompanySummary[]> {
  // Under the address of a company there is only that company.
  if (isConfined() || isAtOwnAddress()) return [];
  return companiesElsewhere(ctx, getEmailAddresses);
}

/**
 * Under the address of a company: how many projects the person takes part in
 * at others. Only the number, no names; null everywhere else.
 */
export async function countProjectsElsewhere(
  ctx: AccessContext,
  getEmailAddresses: () => Promise<string[]>
): Promise<number | null> {
  if (!isAtOwnAddress()) return null;
  const companies = await companiesElsewhere(ctx, getEmailAddresses);
  const counts = await Promise.all(
    companies.map(({ id }) =>
      runAsCompany(id, async () =>
        Submit.countDocuments(
          await readableSubmitsFilter(
            asGuest(ctx, ctx.company),
            getEmailAddresses
          )
        )
      )
    )
  );
  return counts.reduce((sum, count) => sum + count, 0);
}

async function companiesElsewhere(
  ctx: AccessContext,
  getEmailAddresses: () => Promise<string[]>
): Promise<CompanySummary[]> {
  const here = currentCompanyId();
  const others = (await openCompanyIds()).filter((id) => id !== here);
  // As long as there is only the operator nothing more is asked.
  if (!others.length) return [];
  const closed = await companiesByAccount(ctx.dbUserId, "isShutOut");
  const open = others.filter((id) => !closed.includes(id));

  const takesPart = await readableSubmitsFilter(
    asGuest(ctx, ctx.company),
    getEmailAddresses
  );
  const [named, old] = await acrossCompanies("ownProjects", () =>
    Promise.all([
      Submit.distinct("tenantId", takesPart),
      // From before there were companies: belongs to the operator.
      isOperatorId(here)
        ? null
        : Submit.exists({ $and: [takesPart, { tenantId: null }] }),
    ])
  );
  const ids = new Set([...named.map(String), ...(old ? [OPERATOR_ID] : [])]);
  return findCompanies(open.filter((id) => ids.has(id)));
}

/** The entries of a list from other companies, each with its company. */
export async function listFromOtherCompanies<T extends object>(
  ctx: AccessContext,
  getEmailAddresses: () => Promise<string[]>,
  list: (guest: AccessContext) => Promise<T[]>
): Promise<(T & { company: ProjectCompany })[]> {
  const found = await inOtherCompanies(ctx, getEmailAddresses, list);
  return found.flatMap(({ company, result }) =>
    result.map((entry) => ({ ...entry, company }))
  );
}

/**
 * For the pages of a project: whose it is and whom to ask. The customer reads
 * it, so only what the company puts on its papers anyway.
 */
export async function companyOfProjectPage({
  id,
  name,
}: CompanySummary): Promise<ProjectCompanyView> {
  if (isOperatorId(id)) return { id, name, contact: null };
  const [letterhead, { name: shownName, office }] = await Promise.all([
    loadCompany(),
    companyIdentity(),
  ]);
  return {
    id,
    name,
    contact: {
      name: shownName,
      phone: letterhead.phone,
      email: letterhead.email || office || "",
    },
  };
}

/** Projects at other companies in which the person is the customer. */
export async function projectsAsOwnCustomer(
  /** Verified addresses only. */
  emailAddresses: readonly string[]
): Promise<{ submitId: string; companyId: string; emailAddress: string }[]> {
  if (isConfined() || !emailAddresses.length) return [];
  const here = currentCompanyId();
  const open = new Set(await openCompanyIds());
  const found = await acrossCompanies("ownProjects", () =>
    Submit.find(
      { emailAddress: { $in: [...emailAddresses] } },
      "tenantId emailAddress"
    )
      .sort({ createdAt: -1 })
      .limit(200)
      .lean<{ _id: unknown; tenantId?: string; emailAddress: string }[]>()
  );
  return found
    .map(({ _id, tenantId, emailAddress }) => ({
      submitId: String(_id),
      companyId: tenantId ?? OPERATOR_ID,
      emailAddress,
    }))
    .filter(({ companyId }) => companyId !== here && open.has(companyId));
}
