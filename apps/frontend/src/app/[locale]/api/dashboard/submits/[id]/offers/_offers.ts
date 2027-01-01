import { NextRequest } from "next/server";
import {
  AccessContext,
  canManageOffers,
  canReadSubmit,
  canRelease,
  canSeePrices,
  isSubmitOwner,
} from "@com.synergy/frontend-backend-dashboard/access";
import { officeAddress } from "@com.synergy/frontend-backend-dashboard/closing/officeAddress";
import {
  companyIdentity,
  linkOrigin,
} from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import {
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import { loadPricedArticles } from "@com.synergy/frontend-backend-dashboard/material/articleStore";
import {
  calculate,
  Calculation,
  CalculationInput,
} from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import { loadCalculationValues } from "@com.synergy/frontend-backend-dashboard/offers/calculationValuesStore";
import { articleIdsOf } from "@com.synergy/frontend-backend-dashboard/offers/serviceCalculation";
import { offerForCustomer } from "@com.synergy/frontend-backend-dashboard/offers/customerView";
import {
  Offer,
  OfferAnswer,
  offerName,
} from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { storeOfferPdf } from "@com.synergy/frontend-backend-dashboard/offers/offerFiles";
import {
  buildOfferAnswerMail,
  buildOfferMail,
} from "@com.synergy/frontend-backend-dashboard/offers/offerMail";
import {
  noteSent,
  OfferError,
  startSending,
  stopSending,
} from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import { dashboardLinks } from "@com.synergy/frontend-backend-dashboard/participants";
import { PdfError } from "@com.synergy/frontend-backend-dashboard/pdf/htmlToPdf";
import { loadCompany } from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import {
  featureConfig,
  isFeatureOn,
} from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { emitEvent } from "@com.synergy/frontend-backend-dashboard/platform/events";
import {
  formatDay,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  personAuthor,
  Release,
  releaseChange,
} from "@com.synergy/frontend-backend-dashboard/platform/release";
import { sendDashboardMail } from "@com.synergy/frontend-backend-dashboard/sendDashboardMail";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { recordChanges } from "../../../_audit";
import { json } from "../../../_auth";
import { requireFeature } from "../../../_features";
import { linkLocale } from "../../../_invitations";
import { findCustomerId } from "../../../_memberAccounts";
import {
  failed,
  forbidden,
  openSubmitForWrite,
  SubmitWriteGate,
} from "../../../_submitWrite";
import {
  ownStart,
  ownText,
} from "@com.synergy/frontend-backend-dashboard/builder/ownText";

type OfferRight = "read" | "write" | "release";

const OFFICE_RIGHTS: Record<OfferRight, (ctx: AccessContext) => boolean> = {
  read: canSeePrices,
  write: canManageOffers,
  release: canRelease,
};

/**
 * Logged in, „Angebote“ switched on and the Anfrage readable. Who may do
 * what with prices: `openOffice` for the office, `isCustomer` for the person
 * who sent the Anfrage. Nobody else (Subfirmen, Monteure) gets an offer.
 */
export async function openOffers(
  req: NextRequest,
  submitId: string,
  offerId?: string
): Promise<
  | { gate: SubmitWriteGate; isOffice: boolean; isCustomer: boolean }
  | { error: Response }
> {
  const gate = await openSubmitForWrite(
    req,
    submitId,
    offerId === undefined ? [] : [offerId]
  );
  if ("error" in gate) return gate;
  const off = await requireFeature("offers");
  if (off) return { error: off };
  const { ctx, submit, getEmailAddresses } = gate;
  if (!(await canReadSubmit(ctx, submit, getEmailAddresses))) {
    return { error: forbidden() };
  }
  const isOffice = canSeePrices(ctx);
  const isCustomer =
    !isOffice && (await isSubmitOwner(submit, getEmailAddresses));
  if (!isOffice && !isCustomer) return { error: forbidden() };
  return { gate, isOffice, isCustomer };
}

const NO_RIGHT: Record<OfferRight, string> = {
  read: "Zum Ansehen fehlt das Recht „Angebote und Preise“.",
  write: "Zum Ändern fehlt das Recht „Angebote und Preise“.",
  release:
    "Zum Freigeben fehlt das Recht „Angebote, Rechnungen und Unterlagen freigeben“.",
};

/** Like `openOffers`, but only for the office with this right. */
export async function openOffice(
  req: NextRequest,
  submitId: string,
  right: OfferRight,
  offerId?: string
): Promise<{ gate: SubmitWriteGate } | { error: Response }> {
  const opened = await openOffers(req, submitId, offerId);
  if ("error" in opened) return opened;
  return OFFICE_RIGHTS[right](opened.gate.ctx)
    ? { gate: opened.gate }
    : { error: forbidden(NO_RIGHT[right]) };
}

/** Sentences for the user stay; everything else goes to the log. */
export function offerFailed(error: unknown): Response {
  if (error instanceof OfferError || error instanceof PdfError) {
    return json({ success: false, error: error.message }, error.status);
  }
  return failed(error);
}

/** Calculates with the values and prices of now. */
export async function calculateNow(
  input: CalculationInput
): Promise<Calculation> {
  const [values, articles, { priceMaxAgeDays }] = await Promise.all([
    loadCalculationValues(),
    loadPricedArticles(articleIdsOf(input)),
    featureConfig("dealers"),
  ]);
  return calculate(input, {
    values,
    articles,
    today: todayInVienna(),
    maxAgeDays: priceMaxAgeDays,
  });
}

/** Release, sending and withdrawal in the Änderungsprotokoll. */
export const recordRelease = (
  ctx: AccessContext,
  offer: Offer,
  before: Release | null
) =>
  recordChanges(
    ctx,
    { entityType: "offer", entityId: offer._id, submitId: offer.submitId },
    "update",
    "release",
    [releaseChange(before, offer.release)],
    offerName(offer)
  );

export const recordOffer = (
  ctx: AccessContext,
  offer: Offer,
  action: "create" | "update" | "delete",
  key: string,
  before: string | null,
  after: string | null
) =>
  recordChanges(
    ctx,
    { entityType: "offer", entityId: offer._id, submitId: offer.submitId },
    action,
    "value",
    [{ key, before, after }],
    offerName(offer)
  );

const offerUrl = (input: {
  origin: string;
  locale: string;
  submitId: string;
}) => `${dashboardLinks(input).membersUrl.replace(/\/members$/, "")}/angebot`;

/**
 * Stores the PDF, sends the mail to the customer and notes both. Never
 * throws: the offer stays released, and `problem` says what to do.
 */
export async function sendOffer(
  req: NextRequest,
  gate: SubmitWriteGate,
  offer: Offer,
  locale: string
): Promise<{ offer: Offer; problem: string | null }> {
  const { ctx, submitId } = gate;
  const key = { submitId, offerId: offer._id };
  const to = gate.submit.emailAddress?.trim();
  if (!to) {
    return {
      offer,
      problem:
        "Bei dieser Anfrage gibt es keine E-Mail-Adresse. Bitte das PDF selbst schicken und danach „Als gesendet eintragen“ wählen.",
    };
  }
  let current = offer;
  try {
    current = await startSending(key);
  } catch (error) {
    if (error instanceof OfferError) return { offer, problem: error.message };
    throw error;
  }
  try {
    const customerId = await findCustomerId(to);
    const { origin } = req.nextUrl;
    current = await storeOfferPdf(current, {
      origin,
      dbUserId: ctx.dbUserId,
      customerId,
    });
    const customer = customerId
      ? await User.findById(customerId, "createdUserAuthId").lean<{
          createdUserAuthId?: string | null;
        }>()
      : null;
    const hasAccount = !!customer?.createdUserAuthId;
    const links = {
      origin: await linkOrigin(origin),
      locale: linkLocale(locale),
      submitId,
    };
    const url = offerUrl(links);
    await sendDashboardMail(
      to,
      buildOfferMail(
        {
          offer: offerForCustomer(current, {
            acceptOnline: await isFeatureOn("offerAcceptOnline"),
          }),
          url: hasAccount ? url : dashboardLinks(links).signUpUrl(url),
          hasAccount,
          companyName: (await companyIdentity()).name,
        },
        await ownText("offer")
      )
    );
    const sent = await noteSent(key, personAuthor(ctx), to);
    await recordRelease(ctx, sent, current.release);
    await emitOfferEvent("offerSent", ctx, sent);
    return { offer: sent, problem: null };
  } catch (error) {
    console.error("OFFER_NOT_SENT", error);
    await stopSending(key).catch((reason: unknown) =>
      console.error("OFFER_SENDING_NOT_RESET", reason)
    );
    const reason =
      error instanceof OfferError || error instanceof PdfError
        ? error.message
        : "Die E-Mail ließ sich nicht senden.";
    return {
      offer: current,
      problem: `Das Angebot ist freigegeben, aber noch nicht gesendet. ${reason}`,
    };
  }
}

/** What a new offer begins with, if the company wrote it itself. */
export const ownOfferIntro = async ({
  recipient,
  title,
  validUntil,
}: {
  recipient: string;
  title: string;
  validUntil: string;
}): Promise<string | undefined> =>
  (
    await ownStart("offerIntro", {
      "kunde.name": recipient.split("\n")[0],
      "angebot.titel": title,
      "angebot.gueltig": formatDay(validUntil),
    })
  )?.body;

export const emitOfferEvent = (
  name: "offerSent" | "offerAccepted" | "offerDeclined",
  { dbUserId }: Pick<AccessContext, "dbUserId">,
  { submitId, _id }: Pick<Offer, "submitId" | "_id">
): Promise<void> =>
  emitEvent(name, { submitId, byUserId: dbUserId, offerId: _id });

/** Tells the office that a customer answered; never fails the request. */
export async function sendAnswerMail(
  req: NextRequest,
  offer: Offer,
  answer: OfferAnswer,
  locale: string
): Promise<void> {
  try {
    const [office, submit] = await Promise.all([
      officeAddress(),
      Submit.findById(offer.submitId, SUBMIT_HEADING_FIELDS).lean<{
        title?: string | null;
        data?: unknown;
        manual?: unknown;
      }>(),
    ]);
    await sendDashboardMail(
      office,
      buildOfferAnswerMail(
        {
          number: offer.number,
          answer,
          project: submit ? submitHeading(submit) : "Projekt",
          url: offerUrl({
            origin: await linkOrigin(req.nextUrl.origin),
            locale: linkLocale(locale),
            submitId: offer.submitId,
          }),
        },
        await ownText("offerAnswer")
      )
    );
  } catch (error) {
    console.error("OFFER_ANSWER_MAIL_FAILED", error);
  }
}
