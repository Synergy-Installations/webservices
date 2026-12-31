import { NextRequest } from "next/server";
import { revenuePage } from "@com.synergy/frontend-backend-dashboard/billing/operatorBilling";
import { json } from "../../_auth";
import { billingFailed, openOperatorBilling } from "../../_billing";
import { operatorRoute } from "../../_company";

/** What the subscriptions bring in, and what is open. */
async function handleGet(req: NextRequest) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await revenuePage() });
  } catch (error) {
    return billingFailed(error);
  }
}

export const GET = operatorRoute(handleGet);
