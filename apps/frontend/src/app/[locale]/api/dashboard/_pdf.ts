import { PhotoError } from "@com.synergy/frontend-backend-dashboard/documents/photoData";
import { PdfError } from "@com.synergy/frontend-backend-dashboard/pdf/htmlToPdf";
import { failed } from "./_submitWrite";
import { fileMessage } from "./_submitFiles";

/** A PDF that opens in the browser and is kept nowhere. */
export const pdfResponse = (bytes: Buffer, filename: string): Response =>
  new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });

/** A plain sentence: the PDF opens in a tab of its own. */
export function pdfFailed(error: unknown): Response {
  if (error instanceof PdfError) {
    console.error("PDF_FAILED", error.reason, error.detail);
    return fileMessage(error.message, error.status);
  }
  return error instanceof PhotoError
    ? fileMessage(error.message, error.status)
    : failed(error);
}
