import {
  type Invoice,
  invoiceFilename,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import { renderInvoice } from "@com.synergy/frontend-backend-dashboard/closing/invoiceFiles";
import { contentDisposition } from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";

/** An invoice between two companies as a PDF, in the company that wrote it. */
export async function sendInvoicePaper(
  invoice: Invoice,
  origin: string
): Promise<Response> {
  const bytes = await renderInvoice(invoice, origin);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDisposition(
        invoiceFilename(invoice),
        "attachment"
      ),
      "Cache-Control": "private, no-store",
    },
  });
}
