import { NextRequest } from "next/server";
import { retireCoupon } from "@com.synergy/frontend-backend-dashboard/billing/planStore";
import { recordChanges } from "../../../_audit";
import { json } from "../../../_auth";
import {
  billingFailed,
  openOperatorBilling,
  readBody,
} from "../../../_billing";
import { operatorRoute } from "../../../_company";
import { notFound } from "../../../_submitWrite";

/** `{ retired }`: nobody can use it any more; who did keeps it. */
async function handlePatch(
  req: NextRequest,
  { params }: { params: { couponId: string } }
) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  try {
    const retired = (await readBody(req)).retired === true;
    const coupon = await retireCoupon(params.couponId, retired);
    if (!coupon) return notFound();
    await recordChanges(
      gate.ctx,
      { entityType: "plan", entityId: coupon.id },
      "update",
      "value",
      [
        {
          key: "Gutschein stillgelegt",
          before: retired ? "Nein" : "Ja",
          after: retired ? "Ja" : "Nein",
        },
      ],
      coupon.code
    );
    return json({ success: true, data: coupon });
  } catch (error) {
    return billingFailed(error);
  }
}

export const PATCH = operatorRoute(handlePatch);
