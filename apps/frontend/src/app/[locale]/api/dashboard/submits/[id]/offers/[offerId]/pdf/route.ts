import { NextRequest } from "next/server";
import { isReleased } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { readOfferPdf } from "@com.synergy/frontend-backend-dashboard/offers/offerFiles";
import { offerFilename } from "@com.synergy/frontend-backend-dashboard/offers/offerPdf";
import { findOffer } from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import { notFound } from "../../../../../_submitWrite";
import { offerFailed, openOffers } from "../../_offers";

export const maxDuration = 60;

/** The offer as a PDF; the customer only gets what was released. */
export async function GET(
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
    const bytes = await readOfferPdf(offer, req.nextUrl.origin);
    const name = offerFilename({
      number: offer.number,
      version: offer.release.version,
    });
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${name}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return offerFailed(error);
  }
}
