import { NextRequest } from "next/server";
import { paymentsForExport } from "@com.synergy/frontend-backend-dashboard/billing/operatorBilling";
import { paymentsCsv } from "@com.synergy/frontend-backend-dashboard/billing/revenue";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { billingFailed, openOperatorBilling } from "../../../_billing";
import { operatorRoute } from "../../../_company";

/** Every invoice of the subscriptions, for Excel. */
async function handleGet(req: NextRequest) {
  const gate = await openOperatorBilling(req);
  if ("error" in gate) return gate.error;
  try {
    return new Response(paymentsCsv(await paymentsForExport()), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="abo-rechnungen-${todayInVienna()}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return billingFailed(error);
  }
}

export const GET = operatorRoute(handleGet);
