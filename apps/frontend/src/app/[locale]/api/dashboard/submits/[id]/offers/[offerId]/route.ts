import { NextRequest } from "next/server";
import { parseOfferContent } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import {
  deleteDraft,
  saveDraft,
} from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { json } from "../../../../_auth";
import { badRequest, readJsonBody } from "../../../../_submitWrite";
import { refuse } from "../../../../partners/_prices";
import { offerFailed, openOffice, recordOffer } from "../_offers";
import { projectRoute } from "../../../../_company";

type Params = { params: { id: string; offerId: string } };

/** Saves a draft: { revision, content }. */
async function handlePut(req: NextRequest, { params }: Params) {
  const opened = await openOffice(req, params.id, "write", params.offerId);
  if ("error" in opened) return opened.error;
  const body = await readJsonBody(req);
  if (!isObject(body) || typeof body.revision !== "number") {
    return badRequest();
  }
  const parsed = parseOfferContent(body.content);
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const offer = await saveDraft(
      { submitId: params.id, offerId: params.offerId },
      body.revision,
      parsed.value,
      personAuthor(opened.gate.ctx)
    );
    return json({ success: true, data: offer });
  } catch (error) {
    return offerFailed(error);
  }
}

/** Only a draft; what was released stays. */
async function handleDelete(req: NextRequest, { params }: Params) {
  const opened = await openOffice(req, params.id, "write", params.offerId);
  if ("error" in opened) return opened.error;
  try {
    const offer = await deleteDraft({
      submitId: params.id,
      offerId: params.offerId,
    });
    await recordOffer(
      opened.gate.ctx,
      offer,
      "delete",
      offer.content.title,
      "Entwurf",
      null
    );
    return json({ success: true, data: null });
  } catch (error) {
    return offerFailed(error);
  }
}

export const PUT = projectRoute(handlePut);
export const DELETE = projectRoute(handleDelete);
