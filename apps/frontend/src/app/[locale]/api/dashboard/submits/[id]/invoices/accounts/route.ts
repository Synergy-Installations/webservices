import { NextRequest } from "next/server";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { projectRoute } from "../../../../_company";
import { requireFeature } from "../../../../_features";
import { closingFailed } from "../../closing/_closing";
import { answerWithAccounts } from "../_accounts";
import { openInvoices } from "../_invoices";

/** What is sent and paid of the invoices of an Anfrage. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openInvoices(req, params.id, "read");
  if ("error" in gate) return gate.error;
  if (!(await isFeatureOn("invoiceMails"))) {
    const off = await requireFeature("paymentTracking");
    if (off) return off;
  }
  try {
    return await answerWithAccounts(gate);
  } catch (error) {
    return closingFailed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true });
