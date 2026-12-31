import { NextRequest } from "next/server";
import { planChanges } from "@com.synergy/frontend-backend-dashboard/billing/changes";
import { isPlanUsed } from "@com.synergy/frontend-backend-dashboard/billing/operatorBilling";
import {
  changePlan,
  deletePlan,
  findPlan,
} from "@com.synergy/frontend-backend-dashboard/billing/planStore";
import { parsePlan } from "@com.synergy/frontend-backend-dashboard/billing/plans";
import { recordChanges } from "../../../_audit";
import { json } from "../../../_auth";
import {
  billingFailed,
  openOperatorBilling,
  readBody,
} from "../../../_billing";
import { operatorRoute } from "../../../_company";
import { notFound } from "../../../_submitWrite";
import { refuse } from "../../../settings/_settings";

interface Context {
  params: { planId: string };
}

/**
 * Changes a plan. Limits and functions count for everybody who has it, a new
 * price only for new customers (`move` announces it to the others).
 */
async function handlePut(req: NextRequest, { params }: Context) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  const input = parsePlan(await readBody(req));
  if ("errors" in input) return refuse(input.errors);
  try {
    const before = await changePlan(params.planId, input.value);
    if (!before) return notFound();
    await recordChanges(
      gate.ctx,
      { entityType: "plan", entityId: before.id },
      "update",
      "value",
      planChanges(before, input.value),
      input.value.name
    );
    return json({ success: true, data: await findPlan(before.id) });
  } catch (error) {
    return billingFailed(error);
  }
}

/** `{ retired }`: nobody can choose it any more; who has it keeps it. */
async function handlePatch(req: NextRequest, { params }: Context) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  try {
    const retired = (await readBody(req)).retired === true;
    const before = await changePlan(params.planId, {
      retiredAt: retired ? new Date() : null,
    });
    if (!before) return notFound();
    if (before.retired !== retired) {
      await recordChanges(
        gate.ctx,
        { entityType: "plan", entityId: before.id },
        "update",
        "value",
        [
          {
            key: "Stillgelegt",
            before: before.retired ? "Ja" : "Nein",
            after: retired ? "Ja" : "Nein",
          },
        ],
        before.name
      );
    }
    return json({ success: true, data: await findPlan(before.id) });
  } catch (error) {
    return billingFailed(error);
  }
}

/** Only a plan nobody ever had. */
async function handleDelete(req: NextRequest, { params }: Context) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  try {
    const plan = await findPlan(params.planId);
    if (!plan) return notFound();
    if (await isPlanUsed(plan.id)) {
      return json(
        {
          success: false,
          error:
            "Dieses Paket hat oder hatte schon eine Firma. Sie können es stilllegen.",
        },
        409
      );
    }
    await deletePlan(plan.id);
    await recordChanges(
      gate.ctx,
      { entityType: "plan", entityId: plan.id },
      "delete",
      "value",
      [{ key: "Paket", before: plan.name, after: null }],
      plan.name
    );
    return json({ success: true, data: null });
  } catch (error) {
    return billingFailed(error);
  }
}

export const PUT = operatorRoute(handlePut);
export const PATCH = operatorRoute(handlePatch);
export const DELETE = operatorRoute(handleDelete);
