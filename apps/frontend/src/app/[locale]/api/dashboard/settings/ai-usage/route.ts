import { NextRequest } from "next/server";
import { aiUsageOverview } from "@com.synergy/frontend-backend-dashboard/ai/usage";
import { json, requireAdmin } from "../../_auth";
import { failed } from "../../_submitWrite";
import { companyRoute } from "../../_company";

/** How often Claude was asked this month and last month. Admins only. */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await aiUsageOverview() });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
