import { NextRequest } from "next/server";
import {
  markPayment,
  subscriptionDetails,
} from "@com.synergy/frontend-backend-dashboard/billing/operatorBilling";
import { PAYMENT_STATE_NAMES } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionRules";
import { json } from "../../../../../_auth";
import {
  billingFailed,
  forCompany,
  openOperatorBilling,
  readBody,
  recordByOperator,
} from "../../../../../_billing";
import { operatorRoute } from "../../../../../_company";

export const maxDuration = 60;

/** An invoice of our own: `{ state, paidOn, number }`. */
async function handlePatch(
  req: NextRequest,
  { params }: { params: { companyId: string; paymentId: string } }
) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  const body = await readBody(req);
  try {
    return await forCompany(params.companyId, async (company) => {
      const { before, after } = await markPayment(params.paymentId, body);
      await recordByOperator(
        gate.ctx,
        { entityType: "payment", entityId: params.paymentId },
        [
          {
            key: "Stand",
            before: PAYMENT_STATE_NAMES[before.state],
            after: PAYMENT_STATE_NAMES[after.state],
          },
          {
            key: "Rechnungsnummer",
            before: before.number || null,
            after: after.number || null,
          },
        ],
        `${company.name}: ${before.text}`
      );
      return json({ success: true, data: await subscriptionDetails(company) });
    });
  } catch (error) {
    return billingFailed(error);
  }
}

export const PATCH = operatorRoute(handlePatch);
