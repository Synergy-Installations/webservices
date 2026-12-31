import { NextRequest } from "next/server";
import { isOfficeStaff } from "@com.synergy/frontend-backend-dashboard/access";
import { runAsCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { isDayKey } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { knownGuestCompanies } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { nextDay } from "@com.synergy/frontend-backend-dashboard/portal/availability";
import { visibleDays } from "@com.synergy/frontend-backend-dashboard/portal/crewStore";
import { json, requireUser } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { badRequest, failed, forbidden, notFound } from "../../../_submitWrite";

const MAX_DAYS = 41;

/**
 * „frei“, „teilweise“ or „voll“ for each day, nothing else; null if the
 * company does not show it. Only companies this one worked with.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { companyId: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  if (!isOfficeStaff(gate.ctx)) return forbidden();
  const off = await requireFeature("guestCompanies");
  if (off) return off;
  const from = req.nextUrl.searchParams.get("from");
  if (!isDayKey(from)) return badRequest();
  try {
    const { companyId } = params;
    if (!(await knownGuestCompanies()).includes(companyId)) return notFound();
    const days = await runAsCompany(companyId, () =>
      visibleDays(from, nextDay(from, MAX_DAYS))
    );
    return json({ success: true, data: days });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
