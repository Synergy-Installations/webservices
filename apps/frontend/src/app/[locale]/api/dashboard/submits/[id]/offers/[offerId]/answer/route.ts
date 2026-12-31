import { NextRequest } from "next/server";
import { canManageOffers } from "@com.synergy/frontend-backend-dashboard/access";
import { confirmHold } from "@com.synergy/frontend-backend-dashboard/calendar/confirmHold";
import { offerForCustomer } from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import { parseAnswer } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import {
  answerOffer,
  findOffer,
} from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import { GuestProblem } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import {
  agree,
  forgetApprovals,
  offerRef,
} from "@com.synergy/frontend-backend-dashboard/portal/customerCompany";
import { json } from "../../../../../_auth";
import { requireFeature } from "../../../../../_features";
import { guestFailed } from "../../../../../_guests";
import { forbidden, readJsonBody } from "../../../../../_submitWrite";
import { refuse } from "../../../../../partners/_prices";
import {
  emitOfferEvent,
  offerFailed,
  openOffers,
  recordOffer,
  sendAnswerMail,
} from "../../_offers";
import { projectRoute } from "../../../../../_company";

/**
 * { accepted, name, reason, version, binding }. The customer answers online
 * if that is switched on; the office enters what it heard on the phone.
 */
async function handlePost(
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
    const ref = offerRef(params.offerId, parsed.value.version);
    if (online && parsed.value.accepted) {
      const open = await findOffer({
        submitId: params.id,
        offerId: params.offerId,
      });
      const view = offerForCustomer(open, { acceptOnline: true });
      // Otherwise `answerOffer` says what is wrong with it.
      if (view.canAnswer && view.version === parsed.value.version) {
        const isEnough = await agree(
          params.id,
          {
            ref,
            cents: view.totals.grossCents,
            name: parsed.value.name,
          },
          gate.ctx
        );
        if (!isEnough) {
          return json({
            success: true,
            data: { offer: view, isWaiting: true },
          });
        }
      }
    }
    const offer = await answerOffer(
      { submitId: params.id, offerId: params.offerId },
      parsed.value,
      { online, byUserId: gate.ctx.dbUserId }
    );
    const { accepted, name } = parsed.value;
    if (!accepted) await forgetApprovals(params.id, ref);
    await recordOffer(
      gate.ctx,
      offer,
      "update",
      "Antwort des Kunden",
      null,
      `${accepted ? "Zusage" : "Absage"} von ${name}${online ? " (im Dashboard)" : " (vom Büro eingetragen)"}`
    );
    await emitOfferEvent(
      accepted ? "offerAccepted" : "offerDeclined",
      gate.ctx,
      offer
    );
    // OFFER ACCEPTED, online or entered by the office: a reserved Montage-
    // termin becomes fixed. The answer is stored by now, so a failure here
    // must not fail the request; the office can still fix it by hand.
    if (accepted) {
      await confirmHold(params.id, new Date(), gate.ctx.userId).catch((error) =>
        console.error("CONFIRM_HOLD_FAILED", params.id, error)
      );
    }
    if (!online) return json({ success: true, data: { offer } });
    if (offer.answer) {
      await sendAnswerMail(req, offer, offer.answer, params.locale);
    }
    return json({
      success: true,
      data: { offer: offerForCustomer(offer, { acceptOnline: true }) },
    });
  } catch (error) {
    return error instanceof GuestProblem
      ? guestFailed(error)
      : offerFailed(error);
  }
}

export const POST = projectRoute(handlePost);
