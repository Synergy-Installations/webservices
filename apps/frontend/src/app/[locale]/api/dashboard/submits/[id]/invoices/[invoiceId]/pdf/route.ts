import { NextRequest } from "next/server";
import { invoiceFilename } from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import { openInvoicePdf } from "@com.synergy/frontend-backend-dashboard/closing/invoiceFiles";
import { findInvoice } from "@com.synergy/frontend-backend-dashboard/closing/invoiceStore";
import { contentDisposition } from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import { sendStoredFile } from "../../../../../_submitFiles";
import { closingFailed } from "../../../closing/_closing";
import { openInvoices } from "../../_invoices";
import { projectRoute } from "../../../../../_company";

export const maxDuration = 60;

/** The invoice as a PDF to save; a draft says so on the page. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string; invoiceId: string } }
) {
  const { id: submitId, invoiceId } = params;
  const gate = await openInvoices(req, submitId, "read", invoiceId);
  if ("error" in gate) return gate.error;
  try {
    const invoice = await findInvoice({ submitId, invoiceId });
    const pdf = await openInvoicePdf(invoice, req.nextUrl.origin);
    if ("filePath" in pdf) {
      return await sendStoredFile(req, {
        ctx: gate.ctx,
        submitId,
        kind: "invoice",
        itemId: invoice._id,
        file: pdf,
        // The page reads the answer itself, which a redirect would not allow.
        download: true,
      });
    }
    return new Response(new Uint8Array(pdf.bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition(
          invoiceFilename(invoice),
          "attachment"
        ),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return closingFailed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true, costs: "pdf" });
