import { NextRequest } from "next/server";
import { readCalculationInput } from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import { offersForCustomer } from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import {
  newOfferContent,
  submitForOffer,
} from "@com.synergy/frontend-backend-dashboard/offers/newDraft";
import type { Offer } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import {
  copyOffer,
  createOffer,
  offersOfSubmit,
} from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import { recipientOf } from "@com.synergy/frontend-backend-dashboard/offers/prefill";
import { startCalculation } from "@com.synergy/frontend-backend-dashboard/offers/startCalculation";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import { json } from "../../../_auth";
import { badRequest, notFound, readJsonBody } from "../../../_submitWrite";
import { refuse } from "../../../partners/_prices";
import { offerFailed, openOffers, openOffice, recordOffer } from "./_offers";
import { projectRoute } from "../../../_company";

type Params = { params: { id: string } };

/**
 * The offers of an Anfrage. The office gets everything, with a start for the
 * calculation. The customer gets what customerView.ts allows, never a draft.
 */
async function handleGet(req: NextRequest, { params }: Params) {
  const opened = await openOffers(req, params.id);
  if ("error" in opened) return opened.error;
  try {
    const [offers, acceptOnline] = await Promise.all([
      offersOfSubmit(params.id),
      isFeatureOn("offerAcceptOnline"),
    ]);
    if (!opened.isOffice) {
      return json({
        success: true,
        data: {
          view: "customer",
          ...offersForCustomer(offers, { acceptOnline }),
        },
      });
    }
    const [submit, company] = await Promise.all([
      submitForOffer(params.id),
      loadCompany(),
    ]);
    if (!submit) return notFound();
    return json({
      success: true,
      data: {
        view: "office",
        offers,
        acceptOnline,
        start: {
          calculation: await startCalculation(submit),
          recipient: recipientOf(submit),
        },
        customerEmail: submit.emailAddress?.trim() || null,
        companyMissing: !company.name || !company.street,
      },
    });
  } catch (error) {
    return offerFailed(error);
  }
}

/**
 * A new draft: { from: "calculation", calculation }, { from: "empty" } or
 * { from: "copy", offerId }.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const opened = await openOffice(req, params.id, "write");
  if ("error" in opened) return opened.error;
  const { ctx } = opened.gate;
  const body = await readJsonBody(req);
  const input = isObject(body) ? body : {};
  const by = personAuthor(ctx);
  try {
    let offer: Offer;
    if (input.from === "copy") {
      if (!isDocumentId(input.offerId)) return notFound();
      const { validDays } = await featureConfig("offers");
      offer = await copyOffer(
        { submitId: params.id, offerId: input.offerId },
        by,
        validDays
      );
    } else if (input.from === "empty" || input.from === "calculation") {
      const submit = await submitForOffer(params.id);
      if (!submit) return notFound();
      const read =
        input.from === "calculation"
          ? readCalculationInput(input.calculation)
          : null;
      if (read && Object.keys(read.errors).length) return refuse(read.errors);
      offer = await createOffer(
        params.id,
        await newOfferContent(submit, read?.input ?? null),
        by
      );
    } else return badRequest();
    await recordOffer(
      ctx,
      offer,
      "create",
      "Angebot",
      null,
      "Entwurf angelegt"
    );
    return json({ success: true, data: offer }, 201);
  } catch (error) {
    return offerFailed(error);
  }
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);
