import Chat from "../../../db/models/chat";
import Submit from "../../../db/models/submit";
import Step from "../../../db/models/step";
import Message from "../../../db/models/message";
import User from "../../../db/models/user";
import type { MemberAccessShape } from "../../../auth/access";
import { personLabel, submitHeading } from "../../../auth/invitations";
import {
  dashboardLinks,
  messageRecipientIds,
} from "../../../auth/participants";
import { toObjectIdString } from "../../../auth/submitInput";
import { buildMessageMail } from "./messageMail";
import { sendDashboardMailEach } from "./sendDashboardMail";

/** How many earlier messages the mail shows. */
const EARLIER_MESSAGES = 5;

export interface SendMessageNotificationInput {
  /** Where the request came from (`req.nextUrl.origin`), for the link. */
  origin: string;
  locale: string;
  submitId: string;
  /** The step or the chat the message was posted in (one of them). */
  stepId?: string;
  chatId?: string;
  message: {
    _id?: unknown;
    message: string;
    sentByUserId?: unknown;
  };
}

interface NamedUser {
  _id: unknown;
  firstName?: string | null;
  lastName?: string | null;
  emailAddress?: string | null;
  createdUserAuthId?: string | null;
}

/**
 * Mails the participants of a step or chat about a new message: its members
 * who may read it and, for public ones, the members of the Anfrage who may
 * read it (`messageRecipientIds`) — never the sender. Only people with an
 * account: who has not signed up yet gets the invitation first. One mail
 * per person, so nobody sees the others' addresses. "Jetzt antworten"
 * opens the chat of the step or the chat group on the site the message was
 * sent from.
 */
export const sendMessageNotification = async (
  input: SendMessageNotificationInput
): Promise<{ sent: number; failed: number }> => {
  const nothing = { sent: 0, failed: 0 };
  const isStep = !!input.stepId;
  const placeId = input.stepId ?? input.chatId;
  if (!placeId) return nothing;

  const placeModel = isStep ? Step : Chat;
  const [place, submit] = await Promise.all([
    placeModel
      .findOne(
        { _id: placeId, submitId: input.submitId },
        "title visibility members"
      )
      .lean<{
        title?: string | null;
        visibility?: string;
        members?: MemberAccessShape[];
      }>(),
    Submit.findById(input.submitId, "title data members").lean<{
      title?: string | null;
      data?: unknown;
      members?: MemberAccessShape[];
    }>(),
  ]);
  if (!place || !submit) return nothing;

  const senderId = toObjectIdString(input.message.sentByUserId);
  const recipientIds = messageRecipientIds({
    content: place,
    submitMembers: submit.members,
    senderDbUserId: senderId,
  });
  if (!recipientIds.length) return nothing;

  const [recipients, sender, earlier] = await Promise.all([
    User.find(
      { _id: { $in: recipientIds } },
      "emailAddress createdUserAuthId"
    ).lean<NamedUser[]>(),
    senderId
      ? User.findById(
          senderId,
          "firstName lastName emailAddress"
        ).lean<NamedUser>()
      : null,
    Message.find({
      [isStep ? "stepId" : "chatId"]: placeId,
      ...(input.message._id ? { _id: { $ne: input.message._id } } : {}),
    })
      .sort({ createdAt: -1 })
      .limit(EARLIER_MESSAGES)
      .populate("sentByUserId", "firstName lastName emailAddress")
      .lean<
        {
          message?: string;
          createdAt?: Date;
          sentByUserId?: NamedUser | null;
        }[]
      >(),
  ]);

  const addresses = Array.from(
    new Set(
      recipients
        .filter((user) => !!user.createdUserAuthId && !!user.emailAddress)
        .map((user) => String(user.emailAddress).trim().toLowerCase())
    )
  );
  if (!addresses.length) return nothing;

  const links = dashboardLinks({
    origin: input.origin,
    locale: input.locale,
    submitId: input.submitId,
  });
  const mail = buildMessageMail({
    place: isStep ? "step" : "chat",
    placeTitle: place.title ?? "",
    projectName: submitHeading(submit),
    senderName: personLabel(sender),
    message: input.message.message,
    earlier: earlier.map((entry) => ({
      senderName: personLabel(entry.sentByUserId),
      createdAt: entry.createdAt ?? "",
      message: entry.message ?? "",
    })),
    replyUrl: isStep ? links.stepChatUrl(placeId) : links.chatUrl(placeId),
  });

  const result = await sendDashboardMailEach(addresses, mail);
  return { sent: result.sent.length, failed: result.failed.length };
};

export default sendMessageNotification;
