/**
 * What the operator gets to see of other companies and may do there: counts,
 * the state, inviting their admin again, freeing a domain. The only place
 * that looks into another company for the operator, so everything it learns
 * stands in here. Never names of projects or customers, never prices or
 * messages. Server only; `operatorRoute` checks who asks.
 */
import type { AccumulatorOperator, Model } from "mongoose";
import Asset from "../db/models/asset";
import CompanyModel from "../db/models/company";
import CompanyMember from "../db/models/companyMember";
import DomainClaim from "../db/models/domainClaim";
import Message from "../db/models/message";
import Step from "../db/models/step";
import Submit, { NOT_SAMPLE } from "../db/models/submit";
import User from "../db/models/user";
import { ADMIN_RIGHTS } from "../auth/access";
import { dbConnect } from "../db/utils/mongodb";
import {
  clearCompanyCache,
  type CompanyDetails,
  findCompanyDetails,
} from "../platform/companies";
import { acrossCompanies, runAsCompany } from "../platform/companyContext";
import { listMembers, membersWithRights } from "../platform/companyMembers";
import { linkOrigin } from "../platform/companyIdentity";
import type { CompanyState } from "../platform/companyRules";
import { isOperatorId, OPERATOR_ID } from "../platform/tenant";
import { removeDomain } from "./domainStore";
import { type CompanyPlan, companyPlans } from "../billing/operatorBilling";
import { runningSupport } from "./supportStore";
import type { SupportGrant } from "./supportRules";

export interface CompanyNumbers extends CompanyPlan {
  /** Members; guests in projects do not count. */
  people: number;
  projects: number;
  /** Bytes of the files in steps, messages and folders, as far as noted. */
  storage: number;
  /** ISO, to the hour. */
  lastActiveAt: string | null;
}

/** Sums by company. Old documents without the field are the operator's. */
async function byCompany(
  model: Model<any>,
  sum: AccumulatorOperator,
  match: Record<string, unknown> = {}
): Promise<Map<string, number>> {
  const rows = await acrossCompanies("companyNumbers", () =>
    model.aggregate<{ _id: string | null; sum: number }>([
      { $match: match },
      { $group: { _id: { $ifNull: ["$tenantId", OPERATOR_ID] }, sum } },
    ])
  );
  return new Map(rows.map(({ _id, sum: value }) => [String(_id), value]));
}

/** Sum of a number inside a list, e.g. `files.size`. */
const inList = (path: string) => ({
  $sum: {
    $sum: {
      $map: {
        input: { $cond: [{ $isArray: `$${path}` }, `$${path}`, []] },
        as: "file",
        in: { $ifNull: ["$$file.size", 0] },
      },
    },
  },
});

export async function companyNumbers(
  companies: readonly CompanyDetails[]
): Promise<Record<string, CompanyNumbers>> {
  await dbConnect();
  const ids = companies.map(({ id }) => id);
  const [
    members,
    operators,
    projects,
    ofSteps,
    ofMessages,
    ofFolders,
    active,
    plans,
  ] = await Promise.all([
    byCompany(CompanyMember, { $sum: 1 }, { active: true }),
    runAsCompany(OPERATOR_ID, listMembers),
    byCompany(Submit, { $sum: 1 }, NOT_SAMPLE),
    byCompany(Step, inList("assets")),
    byCompany(Message, inList("assets")),
    byCompany(Asset, { $sum: { $ifNull: ["$asset.size", 0] } }),
    CompanyModel.find({ _id: { $in: ids } }, "lastActiveAt").lean<
      { _id: string; lastActiveAt?: Date | null }[]
    >(),
    companyPlans(companies),
  ]);
  const lastActive = new Map(
    active.map(({ _id, lastActiveAt }) => [_id, lastActiveAt])
  );
  return Object.fromEntries(
    ids.map((id): [string, CompanyNumbers] => [
      id,
      {
        people: isOperatorId(id) ? operators.length : (members.get(id) ?? 0),
        projects: projects.get(id) ?? 0,
        storage: [ofSteps, ofMessages, ofFolders].reduce(
          (sum, sizes) => sum + (sizes.get(id) ?? 0),
          0
        ),
        lastActiveAt: lastActive.get(id)
          ? new Date(lastActive.get(id)!).toISOString()
          : null,
        plan: plans[id]?.plan ?? null,
        withoutPlan: plans[id]?.withoutPlan ?? null,
      },
    ])
  );
}

export interface CompanyAdmin {
  id: string;
  emailAddress: string;
  name: string;
  /** Has signed in at least once. */
  hasAccount: boolean;
}

/** The admins of a company, the first one first: whom to write to. */
export async function companyAdmins(
  companyId: string
): Promise<CompanyAdmin[]> {
  await dbConnect();
  const admins = await runAsCompany(companyId, () =>
    membersWithRights(ADMIN_RIGHTS)
  );
  const users = await User.find(
    { _id: { $in: admins.map(({ userId }) => userId) } },
    "firstName lastName emailAddress createdUserAuthId"
  ).lean<
    {
      _id: unknown;
      firstName?: string | null;
      lastName?: string | null;
      emailAddress?: string;
      createdUserAuthId?: string | null;
    }[]
  >();
  const known = new Map(users.map((user) => [String(user._id), user]));
  return admins.flatMap(({ userId }) => {
    const user = known.get(userId);
    return user
      ? [
          {
            id: userId,
            emailAddress: user.emailAddress ?? "",
            name: [user.firstName, user.lastName].filter(Boolean).join(" "),
            hasAccount: !!user.createdUserAuthId,
          },
        ]
      : [];
  });
}

/** Where people of this company open their dashboard. */
export const originOf = (
  companyId: string,
  requestOrigin: string
): Promise<string> => runAsCompany(companyId, () => linkOrigin(requestOrigin));

/** Does this company let the operator in right now? */
export const supportOf = (companyId: string): Promise<SupportGrant | null> =>
  runAsCompany(companyId, () => runningSupport());

/** The state before; null if there is no such company any more. */
export async function setCompanyState(
  companyId: string,
  state: CompanyState
): Promise<{ state: CompanyState; awaitsRelease?: boolean } | null> {
  if (isOperatorId(companyId)) return null;
  await dbConnect();
  // Whatever the operator decided: nothing waits for them any more.
  const before = await CompanyModel.findOneAndUpdate(
    // A deleted one does not open again: there is nothing in it.
    { _id: companyId, deletion: null },
    { $set: { state }, $unset: { awaitsRelease: "" } },
    { new: false }
  ).lean<{ state: CompanyState; awaitsRelease?: boolean }>();
  clearCompanyCache();
  return before ?? null;
}

/**
 * Takes a domain away from a company, for whoever it really belongs to. Null
 * if the company does not have it.
 */
export async function releaseDomain(
  companyId: string,
  host: string
): Promise<{ host: string } | { error: string } | null> {
  return runAsCompany(companyId, async () => {
    const claim = await DomainClaim.findOne({ host }, "_id").lean<{
      _id: unknown;
    }>();
    if (claim) return removeDomain(String(claim._id));
    // Active without a claim: put there by hand.
    const company = await findCompanyDetails(companyId);
    if (!company?.domains.some((domain) => domain.host === host)) return null;
    await CompanyModel.updateOne(
      { _id: companyId },
      {
        $set: {
          domains: company.domains.filter((domain) => domain.host !== host),
        },
      }
    );
    clearCompanyCache();
    return { host };
  });
}
