import { NextRequest } from "next/server";
import {
  canCreateProjects,
  isOfficeStaff,
} from "@com.synergy/frontend-backend-dashboard/access";
import { summaryOf } from "@com.synergy/frontend-backend-dashboard/services/summary";
import { loadServices } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import { json, requireUser } from "../_auth";
import { companyRoute } from "../_company";
import { requireFeature } from "../_features";
import { failed, forbidden } from "../_submitWrite";

/** What the company offers, for filters and choices of the office. */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("services");
  if (off) return off;
  if (!isOfficeStaff(gate.ctx) && !canCreateProjects(gate.ctx)) {
    return forbidden();
  }
  try {
    return json({ success: true, data: (await loadServices()).map(summaryOf) });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
