import { NextRequest } from "next/server";
import {
  couponText,
  parseCoupon,
} from "@com.synergy/frontend-backend-dashboard/billing/coupons";
import { createCoupon } from "@com.synergy/frontend-backend-dashboard/billing/planStore";
import { recordChanges } from "../../_audit";
import { json } from "../../_auth";
import { billingFailed, openOperatorBilling, readBody } from "../../_billing";
import { operatorRoute } from "../../_company";
import { refuse } from "../../settings/_settings";

/** A new voucher; the list comes with the plans. */
async function handlePost(req: NextRequest) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  const input = parseCoupon(await readBody(req));
  if ("errors" in input) return refuse(input.errors);
  try {
    const coupon = await createCoupon(input.value);
    if (!coupon) return refuse({ code: "Diesen Code gibt es schon." });
    await recordChanges(
      gate.ctx,
      { entityType: "plan", entityId: coupon.id },
      "create",
      "value",
      [{ key: "Gutschein", before: null, after: couponText(coupon) }],
      coupon.code
    );
    return json({ success: true, data: coupon }, 201);
  } catch (error) {
    return billingFailed(error);
  }
}

export const POST = operatorRoute(handlePost);
