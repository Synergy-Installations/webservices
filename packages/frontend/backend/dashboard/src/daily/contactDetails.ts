/** Everything there is about one contact, for its page. Server only. */
import { DELETED_ACCOUNT } from "../portal/accountRules";
import type { Types } from "mongoose";
import { type AccessContext, canSeePrices } from "../auth/access";
import { submitHeading } from "../auth/invitations";
import { invoiceName, invoiceTotals } from "../closing/invoice";
import { toInvoice } from "../closing/invoiceStore";
import InvoiceModel, { type InvoiceInterface } from "../db/models/invoice";
import Message from "../db/models/message";
import OfferModel, { type OfferInterface } from "../db/models/offer";
import Step from "../db/models/step";
import Submit from "../db/models/submit";
import User from "../db/models/user";
import { personLabel } from "../auth/invitations";
import { messageText } from "../messages/message";
import { offerStatus, type OfferStatus } from "../offers/offer";
import { offerTotals } from "../offers/lines";
import { newestVersions } from "../offers/offerSummary";
import { toOffer } from "../offers/offerStore";
import { isFeatureOn } from "../platform/featureStore";
import type { ReleaseState } from "../platform/release";
import { say } from "../language/serverLanguage";

export interface ContactProject {
  _id: string;
  title: string;
  /** The current step; null: none is set. */
  step: string | null;
  createdAt: Date | string;
}
export interface ContactOffer {
  _id: string;
  submitId: string;
  title: string;
  number: string | null;
  status: OfferStatus;
  grossCents: number;
}
export interface ContactInvoice {
  _id: string;
  submitId: string;
  name: string;
  state: ReleaseState;
  issuedOn: string | null;
  grossCents: number;
}
export interface ContactMessage {
  _id: string;
  submitId: string;
  /** Where it was written; one of the two. */
  stepId: string | null;
  chatId: string | null;
  from: string;
  text: string;
  at: Date | string;
}

export interface ContactDetails {
  projects: ContactProject[];
  /** Null: not for this person, or the function is off. */
  offers: ContactOffer[] | null;
  invoices: ContactInvoice[] | null;
  /** The newest first. */
  messages: ContactMessage[];
}

const SHOWN_MESSAGES = 10;

/**
 * For people who may read every Anfrage of the company (`canSeeContacts`);
 * offers and invoices only for who sees prices.
 */
export async function loadContactDetails(
  ctx: AccessContext,
  contactId: string
): Promise<ContactDetails> {
  const submits = await Submit.find(
    { contactId },
    "title data manual createdAt currentStepId"
  )
    .sort({ createdAt: -1 })
    .limit(200)
    .lean<
      {
        _id: Types.ObjectId;
        title?: string | null;
        data?: unknown;
        manual?: unknown;
        createdAt: Date;
        currentStepId?: Types.ObjectId | null;
      }[]
    >();
  const ids = submits.map(({ _id }) => _id);
  const seesPrices = canSeePrices(ctx);
  const [withOffers, withInvoices] = await Promise.all([
    seesPrices && isFeatureOn("offers"),
    seesPrices && isFeatureOn("invoiceDrafts"),
  ]);
  const [steps, offers, invoices, messages] = await Promise.all([
    Step.find(
      { _id: { $in: submits.flatMap((s) => s.currentStepId ?? []) } },
      "title"
    ).lean<{ _id: unknown; title?: string }[]>(),
    withOffers
      ? OfferModel.find({ submitId: { $in: ids } })
          .sort({ updatedAt: -1 })
          .limit(200)
          .lean<OfferInterface[]>()
      : null,
    withInvoices
      ? InvoiceModel.find({ submitId: { $in: ids } })
          .sort({ createdAt: -1 })
          .limit(200)
          .lean<InvoiceInterface[]>()
      : null,
    Message.find(
      { submitId: { $in: ids }, deletedAt: null },
      "message assets createdAt submitId stepId chatId sentByUserId"
    )
      .sort({ createdAt: -1 })
      .limit(SHOWN_MESSAGES)
      .lean<
        {
          _id: unknown;
          message: string;
          assets?: { type?: string }[];
          createdAt: Date;
          submitId: unknown;
          stepId?: unknown;
          chatId?: unknown;
          sentByUserId?: unknown;
        }[]
      >(),
  ]);
  const writers = await User.find(
    { _id: { $in: messages.flatMap((m) => m.sentByUserId ?? []) } },
    "firstName lastName emailAddress"
  ).lean<{ _id: unknown; firstName?: string; lastName?: string }[]>();
  const names = new Map(
    writers.map((user) => [String(user._id), personLabel(user)])
  );
  const titles = new Map(
    steps.map(({ _id, title }) => [String(_id), title?.trim() || null])
  );
  return {
    projects: submits.map((submit) => ({
      _id: String(submit._id),
      title: submitHeading(submit),
      step: titles.get(String(submit.currentStepId ?? "")) ?? null,
      createdAt: submit.createdAt,
    })),
    offers:
      offers &&
      newestVersions(offers.map(toOffer)).map((offer) => ({
        _id: offer._id,
        submitId: offer.submitId,
        title: offer.content.title,
        number: offer.number,
        status: offerStatus(offer),
        grossCents: offerTotals(offer.content.lines, offer.content.tax)
          .grossCents,
      })),
    invoices:
      invoices &&
      invoices.map(toInvoice).map((invoice) => ({
        _id: invoice._id,
        submitId: invoice.submitId,
        name: invoiceName(invoice, say),
        state: invoice.release.state,
        issuedOn: invoice.issuedOn,
        grossCents: invoiceTotals(invoice.content).due.grossCents,
      })),
    messages: messages.map((message) => ({
      _id: String(message._id),
      submitId: String(message.submitId),
      stepId: message.stepId ? String(message.stepId) : null,
      chatId: message.stepId ? null : String(message.chatId ?? "") || null,
      from: names.get(String(message.sentByUserId)) ?? say(DELETED_ACCOUNT),
      text: messageText(message),
      at: message.createdAt,
    })),
  };
}
