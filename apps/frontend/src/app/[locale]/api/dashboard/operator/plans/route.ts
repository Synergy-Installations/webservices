import { NextRequest } from "next/server";
import { planChanges } from "@com.synergy/frontend-backend-dashboard/billing/changes";
import { plansPage } from "@com.synergy/frontend-backend-dashboard/billing/operatorBilling";
import { createPlan } from "@com.synergy/frontend-backend-dashboard/billing/planStore";
import { parsePlan } from "@com.synergy/frontend-backend-dashboard/billing/plans";
import { recordChanges } from "../../_audit";
import { json } from "../../_auth";
import { billingFailed, openOperatorBilling, readBody } from "../../_billing";
import { operatorRoute } from "../../_company";
import { refuse } from "../../settings/_settings";

/** Plans with how many companies run on them, and the vouchers. */
async function handleGet(req: NextRequest) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await plansPage() });
  } catch (error) {
    return billingFailed(error);
  }
}

async function handlePost(req: NextRequest) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  const input = parsePlan(await readBody(req));
  if ("errors" in input) return refuse(input.errors);
  try {
    const plan = await createPlan(input.value);
    await recordChanges(
      gate.ctx,
      { entityType: "plan", entityId: plan.id },
      "create",
      "value",
      planChanges(null, plan),
      plan.name
    );
    return json({ success: true, data: plan }, 201);
  } catch (error) {
    return billingFailed(error);
  }
}

export const GET = operatorRoute(handleGet);
export const POST = operatorRoute(handlePost);
