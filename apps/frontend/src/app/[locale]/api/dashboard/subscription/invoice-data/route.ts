import { NextRequest } from "next/server";
import { saveInvoiceData } from "@com.synergy/frontend-backend-dashboard/billing/subscriptionActions";
import {
  INVOICE_FIELDS,
  type InvoiceField,
} from "@com.synergy/frontend-backend-dashboard/billing/vat";
import { recordChanges } from "../../_audit";
import { json } from "../../_auth";
import { billingFailed, openSubscription, readBody } from "../../_billing";
import { companyRoute } from "../../_company";

export const maxDuration = 60;

/** Company, address and UID; a UID of the EU is checked at VIES. */
async function handlePut(req: NextRequest) {
  const gate = await openSubscription(req);
  if ("error" in gate) return gate.error;
  try {
    const { before, after } = await saveInvoiceData(await readBody(req));
    await recordChanges(
      gate.ctx,
      { entityType: "subscription", entityId: String(after._id) },
      "update",
      "value",
      (Object.keys(INVOICE_FIELDS) as InvoiceField[])
        .filter((key) => before.invoiceData[key] !== after.invoiceData[key])
        .map((key) => ({
          key: INVOICE_FIELDS[key].label,
          before: before.invoiceData[key] || null,
          after: after.invoiceData[key] || null,
        })),
      "Daten für die Rechnung"
    );
    return json({ success: true, data: { uidCheck: after.uidCheck } });
  } catch (error) {
    return billingFailed(error);
  }
}

export const PUT = companyRoute(handlePut, { inReadOnly: true });
