import { NextRequest } from "next/server";
import { announceNewPrice } from "@com.synergy/frontend-backend-dashboard/billing/operatorBilling";
import { findPlan } from "@com.synergy/frontend-backend-dashboard/billing/planStore";
import { recordChanges } from "../../../../_audit";
import { json } from "../../../../_auth";
import { billingFailed, openOperatorBilling } from "../../../../_billing";
import { operatorRoute } from "../../../../_company";
import { notFound } from "../../../../_submitWrite";

export const maxDuration = 60;

/**
 * Everybody with this plan pays the price of today, after the time of
 * notice. Each gets a mail. Can be repeated: who knows it already is left
 * out.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { planId: string } }
) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  try {
    const plan = await findPlan(params.planId);
    if (!plan) return notFound();
    const { companies } = await announceNewPrice(plan);
    if (companies.length) {
      await recordChanges(
        gate.ctx,
        { entityType: "plan", entityId: plan.id },
        "update",
        "release",
        [
          {
            key: "Neuer Preis angekündigt",
            before: null,
            after:
              companies.length === 1 ? "1 Firma" : `${companies.length} Firmen`,
          },
        ],
        plan.name
      );
    }
    return json({ success: true, data: { companies: companies.length } });
  } catch (error) {
    return billingFailed(error);
  }
}

export const POST = operatorRoute(handlePost);
