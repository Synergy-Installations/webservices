import { NextRequest } from "next/server";
import { quoteFor } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionActions";
import { json } from "../../_auth";
import { billingFailed, openSubscription, readBody } from "../../_billing";
import { companyRoute } from "../../_company";

export const maxDuration = 60;

/** `{ planId, interval, persons, coupon }`: what it costs. Changes nothing. */
async function handlePost(req: NextRequest) {
  const gate = await openSubscription(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await quoteFor(await readBody(req)) });
  } catch (error) {
    return billingFailed(error);
  }
}

export const POST = companyRoute(handlePost, { inReadOnly: true });
