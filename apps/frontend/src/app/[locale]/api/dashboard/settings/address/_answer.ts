import { companyLimits } from "@com.synergy/frontend-backend-dashboard/billing/limits";
import {
  type DomainView,
  listDomains,
} from "@com.synergy/frontend-backend-dashboard/companies/domainStore";
import { missingForHosting } from "@com.synergy/frontend-backend-dashboard/companies/outside";
import {
  addressSwitches,
  findCompanyDetails,
} from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { json } from "../../_auth";

/** What „Adressen“ in the settings shows. */
export interface AddressSettings {
  slug: string | null;
  domains: DomainView[];
  /** May add own domains, by the subscription. */
  mayAddDomains: boolean;
  /** Set up on the side of SYNERGIE; else adding one is not offered. */
  isReady: boolean;
  /** Is a dashboard under an own domain possible? */
  mayHaveDashboard: boolean;
}

export async function answerAddress(more: Record<string, unknown> = {}) {
  const [company, domains, limits, isOn] = await Promise.all([
    findCompanyDetails(currentCompanyId()),
    listDomains(),
    companyLimits(),
    addressSwitches(),
  ]);
  const data: AddressSettings = {
    slug: company?.slug ?? null,
    domains,
    mayAddDomains: limits.ownDomain,
    isReady: missingForHosting().length === 0,
    mayHaveDashboard: isOn.companyDashboardDomains,
  };
  return json({ success: true, data, ...more });
}
