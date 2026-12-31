import { NextRequest } from "next/server";
import { helpInbox } from "@com.synergy/frontend-backend-dashboard/companies/helpStore";
import { json, requireUser } from "../../_auth";
import { operatorRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed } from "../../_submitWrite";

/** The questions of all companies, the open ones first. */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("helpRequests");
  if (off) return off;
  try {
    return json({ success: true, data: await helpInbox(gate.ctx.dbUserId) });
  } catch (error) {
    return failed(error);
  }
}

export const GET = operatorRoute(handleGet);
