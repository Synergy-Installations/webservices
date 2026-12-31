import { NextRequest } from "next/server";
import { orderPlan } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionActions";
import { ownSubscription } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionStore";
import { recordChanges } from "../../_audit";
import { json } from "../../_auth";
import {
  billingFailed,
  openSubscription,
  readBody,
  subscriptionUrl,
} from "../../_billing";
import { companyRoute } from "../../_company";

export const maxDuration = 60;

/**
 * The first plan: `{ planId, interval, persons, coupon, way, accepted,
 * termsVersion }`. Answers with the page to pay on, or null if it runs
 * already (auf Rechnung, free plan).
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { locale?: string } }
) {
  const gate = await openSubscription(req);
  if ("error" in gate) return gate.error;
  try {
    const { url, planName } = await orderPlan({
      body: await readBody(req),
      by: gate.ctx.dbUserId,
      returnUrl: await subscriptionUrl(req, params.locale),
    });
    const { _id, terms } = await ownSubscription();
    await recordChanges(
      gate.ctx,
      { entityType: "subscription", entityId: String(_id) },
      "update",
      "value",
      [
        {
          key: url ? "Bestellung begonnen" : "Bestellt",
          before: null,
          after: planName,
        },
        {
          key: "Bedingungen bestätigt",
          before: null,
          after: terms?.version || "Ja",
        },
      ],
      "Abo"
    );
    return json({ success: true, data: { url } });
  } catch (error) {
    return billingFailed(error);
  }
}

export const POST = companyRoute(handlePost, { inReadOnly: true });
