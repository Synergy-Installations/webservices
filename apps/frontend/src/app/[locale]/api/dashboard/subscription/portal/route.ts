import { NextRequest } from "next/server";
import { openPortal } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionActions";
import { json } from "../../_auth";
import {
  billingFailed,
  openSubscription,
  subscriptionUrl,
} from "../../_billing";
import { companyRoute } from "../../_company";

export const maxDuration = 60;

/** The page of the payment service for invoices and the way of paying. */
async function handlePost(
  req: NextRequest,
  { params }: { params: { locale?: string } }
) {
  const gate = await openSubscription(req);
  if ("error" in gate) return gate.error;
  try {
    const url = await openPortal(await subscriptionUrl(req, params.locale));
    return json({ success: true, data: { url } });
  } catch (error) {
    return billingFailed(error);
  }
}

export const POST = companyRoute(handlePost, { inReadOnly: true });
