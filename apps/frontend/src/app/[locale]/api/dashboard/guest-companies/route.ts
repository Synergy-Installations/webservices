import { NextRequest } from "next/server";
import { isOfficeStaff } from "@com.synergy/frontend-backend-dashboard/access";
import { findCompanies } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { knownGuestCompanies } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { json, requireUser } from "../_auth";
import { companyRoute } from "../_company";
import { requireFeature } from "../_features";
import { failed, forbidden } from "../_submitWrite";

/** Companies this one worked with: id and name. There is no list of others. */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  if (!isOfficeStaff(gate.ctx)) return forbidden();
  const off = await requireFeature("guestCompanies");
  if (off) return off;
  try {
    const companies = await findCompanies(await knownGuestCompanies());
    return json({
      success: true,
      data: companies.map(({ id, name }) => ({ id, name })),
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
