import { NextRequest } from "next/server";
import { subscriptionPage } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionPage";
import { json } from "../_auth";
import { billingFailed, openSubscription } from "../_billing";
import { companyRoute } from "../_company";

export const maxDuration = 60;

/**
 * Plan, usage, invoices and what can be chosen. Asks the payment service for
 * the state first: whoever comes back from paying sees it at once.
 */
async function handleGet(req: NextRequest) {
  const gate = await openSubscription(req);
  if ("error" in gate) return gate.error;
  try {
    return json({
      success: true,
      data: await subscriptionPage(req.nextUrl.origin),
    });
  } catch (error) {
    return billingFailed(error);
  }
}

export const GET = companyRoute(handleGet);
