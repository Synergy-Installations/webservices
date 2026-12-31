/**
 * Companies that set themselves up and never chose a plan. For a while they
 * work within the limits of the smallest plan they could have, then they can
 * only read. Companies the operator set up keep the rule of „Abos“
 * (`freeDays`). Server only.
 */
import SubscriptionModel, {
  type SubscriptionInterface,
} from "../db/models/subscription";
import { type CompanyDetails, findCompanyDetails } from "../platform/companies";
import { currentCompanyId, runAsCompany } from "../platform/companyContext";
import { featureConfig } from "../platform/featureStore";
import { OPERATOR_ID } from "../platform/tenant";
import { connect, offeredPlans } from "./planStore";
import { type Plan, smallestPlan } from "./plans";

type Known = Pick<CompanyDetails, "kind" | "signedUp" | "awaitsRelease">;

/** „So lange geht es ohne Paket“, as the operator set it. */
export const signUpDays = (): Promise<number> =>
  runAsCompany(
    OPERATOR_ID,
    async () => (await featureConfig("companySignUp")).withoutPlanDays
  );

/** Whose limits count until there is a plan. Null: no limits. */
export const lentPlan = (
  company: Known | null,
  plans: readonly Plan[]
): Plan | null =>
  company?.signedUp ? smallestPlan(plans, company.kind) : null;

/**
 * Days without a plan, 0 = without an end. The time of a company that set
 * itself up has not begun while it waits for the operator or while there is
 * no plan it could choose.
 */
export function daysWithoutPlan(
  company: Known | null,
  plans: readonly Plan[],
  days: { freeDays: number; signUpDays: number }
): { freeDays: number; hasBegun: boolean } {
  if (!company?.signedUp) return { freeDays: days.freeDays, hasBegun: true };
  const hasBegun = !company.awaitsRelease && !!lentPlan(company, plans);
  return { freeDays: hasBegun ? days.signUpDays : 0, hasBegun };
}

/** For the company of the frame, as long as it has no plan. */
export async function ownLentPlan(): Promise<Plan | null> {
  const company = await findCompanyDetails(currentCompanyId());
  return company?.signedUp
    ? lentPlan(company, await offeredPlans(company.kind))
    : null;
}

/** Can the company of the frame only read because it has no plan? */
export async function lacksPlan(): Promise<boolean> {
  await connect();
  const subscription = await SubscriptionModel.findOne(
    {},
    "state lockedAt"
  ).lean<Pick<SubscriptionInterface, "state" | "lockedAt">>();
  return (
    !!subscription?.lockedAt &&
    (subscription.state === "none" || subscription.state === "ended")
  );
}
