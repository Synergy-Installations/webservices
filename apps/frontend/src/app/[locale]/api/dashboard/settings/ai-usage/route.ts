import { NextRequest } from "next/server";
import { aiUsageOverview } from "@com.synergy/frontend-backend-dashboard/ai/usage";
import { json, requireAdmin } from "../../_auth";
import { failed } from "../../_submitWrite";

/** How often Claude was asked this month and last month. Admins only. */
export async function GET(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await aiUsageOverview() });
  } catch (error) {
    return failed(error);
  }
}
