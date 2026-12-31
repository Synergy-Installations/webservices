/** „Preise“ on the website: whether there is such a page. Server only. */
import { currentCompanyId } from "../platform/companyContext";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { isOperatorId } from "../platform/tenant";
import { listPlans } from "./planStore";
import { type Pricing, pricingOf } from "./pricing";

/**
 * Null while it is switched off, while there is no visible plan with a price,
 * and under the address of another company.
 */
export async function loadPricing(): Promise<Pricing | null> {
  if (!isOperatorId(currentCompanyId())) return null;
  if (!(await isFeatureOn("pricingPage"))) return null;
  const [plans, canSignUp, { withoutPlanDays }] = await Promise.all([
    listPlans(),
    isFeatureOn("companySignUp"),
    featureConfig("companySignUp"),
  ]);
  return pricingOf(plans, { canSignUp, daysWithoutPlan: withoutPlanDays });
}
