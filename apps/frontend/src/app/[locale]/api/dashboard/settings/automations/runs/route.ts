import { NextRequest } from "next/server";
import { listRuns } from "@com.synergy/frontend-backend-dashboard/builder/ruleRuns";
import { json, requireAdmin } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { failed } from "../../../_submitWrite";

/** What the rules did, the newest first; ?rule=<id> for one of them. */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("automations");
  if (off) return off;
  try {
    const rule = req.nextUrl.searchParams.get("rule");
    return json({ success: true, data: await listRuns(rule) });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
