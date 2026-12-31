import { NextRequest } from "next/server";
import { findInvoice } from "@com.synergy/frontend-backend-dashboard/closing/invoiceStore";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { companyRoute } from "../../../../../_company";
import { sendInvoicePaper } from "../../../../../_invoicePaper";
import { notFound } from "../../../../../_submitWrite";
import { closingFailed } from "../../../../../submits/[id]/closing/_closing";
import { openJobInvoices } from "../../_jobInvoices";

export const maxDuration = 60;

/** The own invoice as a PDF; a draft says so on the page. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { jobId: string; invoiceId: string } }
) {
  const gate = await openJobInvoices(req, params.jobId);
  if ("error" in gate) return gate.error;
  if (!isDocumentId(params.invoiceId)) return notFound();
  try {
    return await sendInvoicePaper(
      await findInvoice({
        submitId: String(gate.job._id),
        invoiceId: params.invoiceId,
      }),
      req.nextUrl.origin
    );
  } catch (error) {
    return closingFailed(error);
  }
}

export const GET = companyRoute(handleGet, { costs: "pdf" });
