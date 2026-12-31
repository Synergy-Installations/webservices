import { NextRequest } from "next/server";
import { waitingFor } from "@com.synergy/frontend-backend-dashboard/daily/waitingStore";
import { getClerkEmailAddresses, json, requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { readableSubmitsFilter } from "../_readableSubmits";
import { failed } from "../_submitWrite";
import { companyRoute } from "../_company";

/**
 * GET: what stands still until this person decides something. The other parts
 * of „Heute“ have their own routes.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("todayPage");
  if (off) return off;
  try {
    const readable = await readableSubmitsFilter(gate.ctx, () =>
      getClerkEmailAddresses(gate.ctx.userId)
    );
    return json({
      success: true,
      data: { waiting: await waitingFor(gate.ctx, readable) },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
