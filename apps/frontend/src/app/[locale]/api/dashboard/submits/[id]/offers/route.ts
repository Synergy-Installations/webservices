import { NextRequest } from "next/server";
import { readCalculationInput } from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import {
  contentFromCalculation,
  offerTitle,
} from "@com.synergy/frontend-backend-dashboard/offers/createContent";
import { offersForCustomer } from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import {
  dayAfter,
  emptyContent,
  Offer,
} from "@com.synergy/frontend-backend-dashboard/offers/offer";
import {
  copyOffer,
  createOffer,
  lastPaymentText,
  offersOfSubmit,
} from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import {
  PREFILL_FIELDS,
  recipientOf,
} from "@com.synergy/frontend-backend-dashboard/offers/prefill";
import { servicesOfInput } from "@com.synergy/frontend-backend-dashboard/offers/serviceCalculation";
import { startCalculation } from "@com.synergy/frontend-backend-dashboard/offers/startCalculation";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  isDocumentId,
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { personAuthor } from "@com.synergy/frontend-backend-dashboard/platform/release";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { json } from "../../../_auth";
import { badRequest, notFound, readJsonBody } from "../../../_submitWrite";
import { refuse } from "../../../partners/_prices";
import {
  calculateNow,
  offerFailed,
  openOffers,
  openOffice,
  recordOffer,
  ownOfferIntro,
} from "./_offers";
import { projectRoute } from "../../../_company";

type Params = { params: { id: string } };

const loadSubmit = (id: string) =>
  Submit.findById(id, PREFILL_FIELDS).lean<{
    _id: unknown;
    title?: string | null;
    data?: unknown;
    manual?: unknown;
    emailAddress?: string | null;
    services?: unknown;
  }>();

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
      loadSubmit(params.id),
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
    const { validDays } = await featureConfig("offers");
    let offer: Offer;
    if (input.from === "copy") {
      if (!isDocumentId(input.offerId)) return notFound();
      offer = await copyOffer(
        { submitId: params.id, offerId: input.offerId },
        by,
        validDays
      );
    } else if (input.from === "empty" || input.from === "calculation") {
      const [submit, payment] = await Promise.all([
        loadSubmit(params.id),
        lastPaymentText(),
      ]);
      if (!submit) return notFound();
      const start = {
        validUntil: dayAfter(todayInVienna(), validDays),
        recipient: recipientOf(submit),
      };
      const introFor = (title: string) => ownOfferIntro({ ...start, title });
      if (input.from === "empty") {
        const services = servicesOfInput(await startCalculation(submit));
        offer = await createOffer(
          params.id,
          emptyContent({
            ...start,
            texts: { payment, intro: (await introFor("")) ?? "" },
            ...(services.length ? { services } : {}),
          }),
          by
        );
      } else {
        const read = readCalculationInput(input.calculation);
        if (Object.keys(read.errors).length) return refuse(read.errors);
        offer = await createOffer(
          params.id,
          contentFromCalculation(read.input, await calculateNow(read.input), {
            ...start,
            payment,
            intro: await introFor(offerTitle(read.input)),
          }),
          by
        );
      }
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
