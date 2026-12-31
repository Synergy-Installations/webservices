import { NextRequest } from "next/server";
import { readPdf } from "@com.synergy/frontend-backend-dashboard/companies/legalStore";
import { publicRoute } from "../../dashboard/_company";

/** A published version as PDF. Terms are there to be read by everybody. */
async function handleGet(
  _req: NextRequest,
  { params }: { params: { textId: string } }
) {
  try {
    const pdf = await readPdf(params.textId);
    if (!pdf) return new Response(null, { status: 404 });
    return new Response(new Uint8Array(pdf.bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(pdf.name)}`,
        // A version never changes, but it can be taken back.
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (error) {
    console.error("LEGAL_PDF_NOT_LOADED", error);
    return new Response(null, { status: 503 });
  }
}

export const GET = publicRoute(handleGet);
