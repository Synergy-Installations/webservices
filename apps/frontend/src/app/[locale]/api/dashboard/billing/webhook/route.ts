import { NextRequest } from "next/server";
import { handleEvent } from "@com.synergy/frontend-backend-dashboard/billing/billingRuns";
import { billingGateway } from "@com.synergy/frontend-backend-dashboard/billing/currentGateway";
import { BadSignature } from "@com.synergy/frontend-backend-dashboard/billing/gateway";
import { withoutCompany } from "../../../../../../lib/company";
import { json } from "../../_auth";

export const maxDuration = 60;

/**
 * Messages of Stripe. Only those with the right signature count, checked on
 * the text exactly as it came. Everything but 2xx makes Stripe send it again.
 */
async function handlePost(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("stripe-signature");
  try {
    const gateway = await billingGateway();
    if (!gateway) return json({ success: false, error: "Not set up" }, 503);
    const event = await gateway.readEvent(rawBody, signature);
    return json({ success: true, data: { result: await handleEvent(event) } });
  } catch (error) {
    if (error instanceof BadSignature) {
      return json({ success: false, error: "Wrong signature" }, 400);
    }
    console.error("BILLING_WEBHOOK_FAILED", error);
    return json({ success: false, error: "Server error" }, 500);
  }
}

export const POST = withoutCompany("webhook", handlePost);
