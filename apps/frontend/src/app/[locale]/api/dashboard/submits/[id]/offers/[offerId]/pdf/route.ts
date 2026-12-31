import { NextRequest } from "next/server";
import { isReleased } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { renderOfferPdf } from "@com.synergy/frontend-backend-dashboard/offers/offerFiles";
import { offerFilename } from "@com.synergy/frontend-backend-dashboard/offers/offerPdf";
import { findOffer } from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import { contentDisposition } from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import { sendStoredFile } from "../../../../../_submitFiles";
import { notFound } from "../../../../../_submitWrite";
import { offerFailed, openOffers } from "../../_offers";
import { projectRoute } from "../../../../../_company";

export const maxDuration = 60;

/**
 * The offer as a PDF to save; the customer only gets what was released. It is
 * the stored file, so that everybody has the same one, or made now: for a
 * draft, or if the storage does not answer.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string; offerId: string } }
) {
  const opened = await openOffers(req, params.id, params.offerId);
  if ("error" in opened) return opened.error;
  try {
    const offer = await findOffer({
      submitId: params.id,
      offerId: params.offerId,
    });
    if (!opened.isOffice && !isReleased(offer)) return notFound();
    const name = offerFilename({
      number: offer.number,
      version: offer.release.version,
    });
    if (offer.pdf) {
      const stored = await sendStoredFile(req, {
        ctx: opened.gate.ctx,
        submitId: params.id,
        kind: "offer",
        itemId: offer._id,
        file: { name, filePath: offer.pdf.filePath },
        // The page reads the answer itself, which a redirect would not allow.
        download: true,
      });
      if (stored.ok) return stored;
    }
    const bytes = await renderOfferPdf(offer, req.nextUrl.origin);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": contentDisposition(name, "attachment"),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return offerFailed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true, costs: "pdf" });
