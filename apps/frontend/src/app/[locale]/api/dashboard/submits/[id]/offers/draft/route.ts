import { NextRequest } from "next/server";
import { canReadContent } from "@com.synergy/frontend-backend-dashboard/access";
import type { ContentAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import { ClaudeError } from "@com.synergy/frontend-backend-dashboard/ai/askClaude";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import { loadPricedArticles } from "@com.synergy/frontend-backend-dashboard/material/articleStore";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import {
  askForOfferDraft,
  contentFromAiDraft,
} from "@com.synergy/frontend-backend-dashboard/offers/aiDraft";
import { materialOfSubmit } from "@com.synergy/frontend-backend-dashboard/offers/aiMaterial";
import { offerTitle } from "@com.synergy/frontend-backend-dashboard/offers/createContent";
import { dayAfter } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import {
  createOffer,
  lastPaymentText,
} from "@com.synergy/frontend-backend-dashboard/offers/offerStore";
import {
  PREFILL_FIELDS,
  recipientOf,
} from "@com.synergy/frontend-backend-dashboard/offers/prefill";
import { featureConfig } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import {
  isDocumentId,
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { CLAUDE } from "@com.synergy/frontend-backend-dashboard/platform/release";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  calculateNow,
  ownOfferIntro,
} from "@com.synergy/frontend-backend-dashboard/offers/newDraft";
import { json } from "../../../../_auth";
import { requireFeature } from "../../../../_features";
import { findCustomerId } from "../../../../_memberAccounts";
import {
  notFound,
  readJsonBody,
  SubmitWriteGate,
} from "../../../../_submitWrite";
import { offerFailed, openOffice, recordOffer } from "../_offers";
import { projectRoute } from "../../../../_company";
import { loadCalculationValues } from "@com.synergy/frontend-backend-dashboard/offers/calculationValuesStore";
import { startCalculation } from "@com.synergy/frontend-backend-dashboard/offers/startCalculation";

export const maxDuration = 60;

type Params = { params: { id: string } };

const MAX_MESSAGES = 60;

/** The newest messages of the chats this user may read, the oldest first. */
async function readMessages(gate: SubmitWriteGate, ids?: string[]) {
  const chats = await Chat.find(
    { submitId: gate.submitId },
    "visibility members"
  ).lean<(ContentAccessShape & { _id: unknown })[]>();
  const readable: unknown[] = [];
  for (const chat of chats) {
    // `openOffice` has checked that the Anfrage itself is readable.
    if (await canReadContent(gate.ctx, chat, "chats", async () => true)) {
      readable.push(chat._id);
    }
  }
  const [messages, customerId] = await Promise.all([
    Message.find(
      {
        submitId: gate.submitId,
        chatId: { $in: readable },
        ...(ids ? { _id: { $in: ids } } : {}),
      },
      "message sentByUserId createdAt"
    )
      .sort({ createdAt: -1 })
      .limit(MAX_MESSAGES)
      .lean<
        {
          _id: unknown;
          message: string;
          sentByUserId: unknown;
          createdAt: Date;
        }[]
      >(),
    findCustomerId(gate.submit.emailAddress),
  ]);
  return messages.reverse().map((message) => ({
    _id: String(message._id),
    text: message.message,
    fromOffice: String(message.sentByUserId) !== customerId,
    createdAt: message.createdAt,
  }));
}

async function open(req: NextRequest, submitId: string) {
  const opened = await openOffice(req, submitId, "write");
  if ("error" in opened) return opened;
  const off = await requireFeature("offerAiDraft");
  return off ? { error: off } : opened;
}

/** The messages the office can give to Claude; none goes without a tick. */
async function handleGet(req: NextRequest, { params }: Params) {
  const opened = await open(req, params.id);
  if ("error" in opened) return opened.error;
  try {
    return json({ success: true, data: await readMessages(opened.gate) });
  } catch (error) {
    return offerFailed(error);
  }
}

/** { messageIds } → a new draft, written by Claude and marked as such. */
async function handlePost(req: NextRequest, { params }: Params) {
  const opened = await open(req, params.id);
  if ("error" in opened) return opened.error;
  const { gate } = opened;
  const body = await readJsonBody(req);
  const messageIds =
    isObject(body) && Array.isArray(body.messageIds)
      ? body.messageIds.filter(isDocumentId).slice(0, MAX_MESSAGES)
      : [];
  try {
    const submit = await Submit.findById(params.id, PREFILL_FIELDS).lean<{
      _id: unknown;
      title?: string | null;
      data?: unknown;
      manual?: unknown;
      services?: unknown;
    }>();
    if (!submit) return notFound();
    const [messages, articles, payment, { validDays }, values] =
      await Promise.all([
        messageIds.length ? readMessages(gate, messageIds) : [],
        loadPricedArticles(),
        lastPaymentText(),
        featureConfig("offers"),
        loadCalculationValues(),
      ]);
    const draft = await askForOfferDraft({
      text: materialOfSubmit(submit, messages),
      start: await startCalculation(submit),
      articles,
      prices: values.services,
    });
    const start = {
      validUntil: dayAfter(todayInVienna(), validDays),
      recipient: recipientOf(submit),
    };
    const offer = await createOffer(
      params.id,
      contentFromAiDraft(draft, await calculateNow(draft.input), {
        ...start,
        payment,
        intro: await ownOfferIntro({
          ...start,
          title: offerTitle(draft.input),
        }),
      }),
      CLAUDE
    );
    await recordOffer(
      gate.ctx,
      offer,
      "create",
      "Angebot",
      null,
      "Entwurf mit Claude angelegt"
    );
    return json({ success: true, data: offer }, 201);
  } catch (error) {
    if (!(error instanceof ClaudeError)) return offerFailed(error);
    console.error("OFFER_DRAFT_FAILED", error.reason, error.detail);
    return json({ success: false, error: error.message }, error.status);
  }
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost, { costs: "ai" });
