import { NextRequest } from "next/server";
import {
  exportInvoices,
  INVOICE_EXPORTS,
} from "@com.synergy/frontend-backend-dashboard/closing/invoiceExport";
import { findInvoice } from "@com.synergy/frontend-backend-dashboard/closing/invoiceStore";
import { isKeyOf } from "@com.synergy/frontend-backend-dashboard/material/groups";
import { json } from "../../../../../_auth";
import { badRequest } from "../../../../../_submitWrite";
import { closingFailed } from "../../../closing/_closing";
import { openInvoices } from "../../_invoices";
import { projectRoute } from "../../../../../_company";

/**
 * ?format=csv: the files for another program, as text in JSON, because it
 * may be more than one. Only after the release.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string; invoiceId: string } }
) {
  const { id: submitId, invoiceId } = params;
  const gate = await openInvoices(req, submitId, "read", invoiceId);
  if ("error" in gate) return gate.error;
  const format = req.nextUrl.searchParams.get("format") ?? "csv";
  if (!isKeyOf(INVOICE_EXPORTS, format)) return badRequest();
  try {
    const result = exportInvoices(format, [
      await findInvoice({ submitId, invoiceId }),
    ]);
    return "error" in result
      ? badRequest(result.error)
      : json({ success: true, data: result.files });
  } catch (error) {
    return closingFailed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true, costs: "export" });
