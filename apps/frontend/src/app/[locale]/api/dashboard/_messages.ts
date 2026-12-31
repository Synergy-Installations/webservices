import { NextRequest } from "next/server";
import { type Model, Types } from "mongoose";
import { getAuth } from "@clerk/nextjs/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import sendMessageNotification from "@com.synergy/frontend-backend-dashboard/sendMessageNotification";
import { emitEvent } from "@com.synergy/frontend-backend-dashboard/platform/events";
import type {
  ContentAccessShape,
  SubmitAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  pickMessageInput,
  toObjectIdString,
} from "@com.synergy/frontend-backend-dashboard/submitInput";
import { json, userCanReadContent } from "./_auth";
import {
  badRequest,
  failed,
  forbidden,
  mayDoInContent,
  NO_DOCUMENTS_RIGHT,
  notFound,
  openSubmitForWrite,
  readJsonBody,
  type SubmitWriteGate,
  unauthorized,
} from "./_submitWrite";
import { linkOrigin } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { linkLocale } from "./_invitations";

/** Where messages are written: a conversation or a step of an Anfrage. */
export type MessagePlace = { chatId: string } | { stepId: string };

const isStep = (place: MessagePlace): place is { stepId: string } =>
  "stepId" in place;
export const placeIdOf = (place: MessagePlace): string =>
  isStep(place) ? place.stepId : place.chatId;
const modelOf = (place: MessagePlace): Model<any> =>
  isStep(place) ? Step : Chat;

/**
 * Logged in, the place belongs to the Anfrage of the URL and the user may
 * read its messages: members with "Lesen", admins and "all:submits"; a public
 * place only for those who may read the Anfrage.
 */
export async function openPlaceForRead(
  req: NextRequest,
  submitId: string,
  place: MessagePlace
): Promise<
  { submit: SubmitAccessShape; userId: string } | { error: Response }
> {
  const placeId = placeIdOf(place);
  if (!toObjectIdString(submitId) || !toObjectIdString(placeId)) {
    return { error: notFound() };
  }
  const { userId } = getAuth(req);
  if (!userId) return { error: unauthorized() };

  await dbConnect();
  const [submit, content] = await Promise.all([
    Submit.findById(
      submitId,
      "emailAddress members visibility"
    ).lean<SubmitAccessShape>(),
    modelOf(place)
      .findOne({ _id: placeId, submitId }, "visibility members")
      .lean<ContentAccessShape>(),
  ]);
  if (!submit || !content) return { error: notFound() };
  if (!(await userCanReadContent(userId, submit, content, "messages"))) {
    return { error: forbidden() };
  }
  return { submit, userId };
}

/** GET …/messages: oldest first. */
export async function listMessages(
  req: NextRequest,
  submitId: string,
  place: MessagePlace
): Promise<Response> {
  try {
    const gate = await openPlaceForRead(req, submitId, place);
    if ("error" in gate) return gate.error;
    const messages = await Message.find(place, "-clientId -deletedByUserId")
      .populate("sentByUserId", "firstName lastName emailAddress")
      .sort({ createdAt: 1 })
      .lean();
    return json({
      success: true,
      data: { submit: { emailAddress: gate.submit.emailAddress }, messages },
    });
  } catch (error) {
    return failed(error);
  }
}

/** May this user write here ("Schreiben")? The place belongs to the Anfrage. */
export async function openPlaceForWrite(
  req: NextRequest,
  submitId: string,
  place: MessagePlace
): Promise<
  { gate: SubmitWriteGate; content: ContentAccessShape } | { error: Response }
> {
  const gate = await openSubmitForWrite(req, submitId, [placeIdOf(place)]);
  if ("error" in gate) return gate;
  const content = await modelOf(place)
    .findOne({ _id: placeIdOf(place), submitId }, "visibility members")
    .lean<ContentAccessShape>();
  if (!content) return { error: notFound() };
  return (await mayDoInContent(gate, content, "messages", "messages"))
    ? { gate, content }
    : { error: forbidden() };
}

/**
 * POST …/messages. Writing needs "Schreiben", files also "Dokumente". Sender,
 * Anfrage and place come from the login and the URL, never from the body.
 */
export async function postMessage(
  req: NextRequest,
  submitId: string,
  place: MessagePlace,
  locale: string | undefined
): Promise<Response> {
  try {
    const opened = await openPlaceForWrite(req, submitId, place);
    if ("error" in opened) return opened.error;
    const { gate, content } = opened;

    const input = pickMessageInput(await readJsonBody(req), submitId);
    if (!input) return badRequest("Text or file is missing");
    if (
      input.assets.length &&
      !(await mayDoInContent(gate, content, "documents", "messages"))
    ) {
      return forbidden(NO_DOCUMENTS_RIGHT);
    }

    const { message, isNew } = await createOnce({
      ...input,
      sentByUserId: gate.ctx.dbUserId,
      submitId,
      ...place,
      // The model requires a conversation; an id of its own matches none.
      ...(isStep(place) ? { chatId: new Types.ObjectId() } : {}),
    });
    // Sent again after a lost answer: stored and mailed already.
    if (!isNew) return json({ success: true, data: message });
    await emitEvent("messageCreated", {
      submitId,
      byUserId: gate.ctx.dbUserId,
      messageId: String(message._id),
      chatId: isStep(place) ? null : place.chatId,
      stepId: isStep(place) ? place.stepId : null,
    });

    // The participants get a mail, not the sender.
    try {
      await sendMessageNotification({
        origin: await linkOrigin(req.nextUrl.origin),
        locale: linkLocale(locale),
        submitId,
        ...place,
        message,
      });
    } catch (error) {
      // The message is saved; a failed e-mail must not report an error.
      console.error("sendMessageNotification failed", error);
    }
    return json({ success: true, data: message }, 201);
  } catch (error) {
    return failed(error);
  }
}

/** Stores a message, or finds it if this sender already sent its `clientId`. */
async function createOnce(
  fields: Record<string, unknown> & { clientId?: string }
): Promise<{ message: any; isNew: boolean }> {
  const { sentByUserId, clientId } = fields;
  const find = () =>
    clientId ? Message.findOne({ sentByUserId, clientId }) : null;
  const existing = await find();
  if (existing) return { message: existing, isNew: false };
  try {
    return { message: await Message.create(fields), isNew: true };
  } catch (error) {
    // Both tries arrived at the same moment: the other one won.
    const other =
      (error as { code?: number })?.code === 11000 ? await find() : null;
    if (!other) throw error;
    return { message: other, isNew: false };
  }
}
