import {
  companyAdmins,
  companyNumbers,
  supportOf,
} from "@com.synergy/frontend-backend-dashboard/companies/forOperator";
import { findCompanyDetails } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { isOperatorId } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { json } from "../../../_auth";

export const notFound = () => json({ success: false, error: "Not found" }, 404);

/**
 * One company as the operator sees it: name, state, counts, addresses and
 * whom to write to. Nothing of what is in there.
 */
export async function answerCompany(id: string, more: object = {}) {
  const company = await findCompanyDetails(id);
  if (!company) return notFound();
  const [numbers, admins, support] = await Promise.all([
    companyNumbers([company]),
    companyAdmins(id),
    isOperatorId(id) ? null : supportOf(id),
  ]);
  const { look: _look, ...shown } = company;
  return json({
    success: true,
    data: { ...shown, ...numbers[id], admins, support },
    ...more,
  });
}
