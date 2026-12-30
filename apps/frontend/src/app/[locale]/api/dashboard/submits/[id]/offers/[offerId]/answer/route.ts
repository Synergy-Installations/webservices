import { NextRequest } from "next/server";
import { canManageOffers } from "@com.synergy/frontend-backend-dashboard/access";
import { offerForCustomer } from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import { parseAnswer } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { answerOffer } from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import { json } from "../../../../../_auth";
import { requireFeature } from "../../../../../_features";
import { forbidden, readJsonBody } from "../../../../../_submitWrite";
import { refuse } from "../../../../../partners/_prices";
import {
  offerFailed,
  openOffers,
  recordOffer,
  sendAnswerMail,
} from "../../_offers";

/**
 * { accepted, name, reason, version, binding }. The customer answers online
 * if that is switched on; the office enters what it heard on the phone.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { locale: string; id: string; offerId: string } }
) {
  const opened = await openOffers(req, params.id, params.offerId);
  if ("error" in opened) return opened.error;
  const { gate, isOffice } = opened;
  const online = !isOffice;
  if (online) {
    const off = await requireFeature("offerAcceptOnline");
    if (off) return off;
  } else if (!canManageOffers(gate.ctx)) return forbidden();

  const parsed = parseAnswer(await readJsonBody(req), { online });
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const offer = await answerOffer(
      { submitId: params.id, offerId: params.offerId },
      parsed.value,
      { online, byUserId: gate.ctx.dbUserId }
    );
    const { accepted, name } = parsed.value;
    await recordOffer(
      gate.ctx,
      offer,
      "update",
      "Antwort des Kunden",
      null,
      `${accepted ? "Zusage" : "Absage"} von ${name}${online ? " (im Dashboard)" : " (vom Büro eingetragen)"}`
    );
    // OFFER ACCEPTED, online or entered by the office: this is the one place
    // for `if (accepted) await confirmHold(params.id)` of the calendar. The
    // answer is stored by now, so a failure there must not fail the request.
    if (!online) return json({ success: true, data: { offer } });
    if (offer.answer) {
      await sendAnswerMail(req, offer, offer.answer, params.locale);
    }
    return json({
      success: true,
      data: { offer: offerForCustomer(offer, { acceptOnline: true }) },
    });
  } catch (error) {
    return offerFailed(error);
  }
}
