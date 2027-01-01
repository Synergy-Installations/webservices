import { NextRequest } from "next/server";
import { isOfficeStaff } from "@com.synergy/frontend-backend-dashboard/access";
import { getClerkEmailAddresses, requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { readableSubmitsFilter } from "../_readableSubmits";
import { forbidden } from "../_submitWrite";

/** „Warten auf Kunden“ is for the office, over the projects it may open. */
export async function openOverview(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  const { ctx } = gate;
  if (!isOfficeStaff(ctx) && !ctx.isMontageAdmin) {
    return { error: forbidden() };
  }
  const off = await requireFeature("customerRequests");
  if (off) return { error: off };
  return {
    ctx,
    readable: await readableSubmitsFilter(ctx, () =>
      getClerkEmailAddresses(ctx.userId)
    ),
  };
}
