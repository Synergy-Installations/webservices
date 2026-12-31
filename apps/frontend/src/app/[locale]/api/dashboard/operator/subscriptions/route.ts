import { NextRequest } from "next/server";
import { subscriptionsOverview } from "@com.synergy/frontend-backend-dashboard/billing/operatorBilling";
import { json } from "../../_auth";
import { billingFailed, openOperatorBilling } from "../../_billing";
import { operatorRoute } from "../../_company";

/** Every company with its subscription, and whether everything is set up. */
async function handleGet(req: NextRequest) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await subscriptionsOverview() });
  } catch (error) {
    return billingFailed(error);
  }
}

export const GET = operatorRoute(handleGet);
