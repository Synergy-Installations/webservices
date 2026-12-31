import Chat from "../../../db/models/chat";
import Submit from "../../../db/models/submit";
import Step from "../../../db/models/step";
import Message from "../../../db/models/message";
import User from "../../../db/models/user";
import { ADMIN_RIGHTS, MemberAccessShape } from "../../../auth/access";
import {
  personLabel,
  SUBMIT_HEADING_FIELDS,
  submitHeading,
} from "../../../auth/invitations";
import {
  dashboardLinks,
  messageRecipientIds,
  officeMissesMessage,
} from "../../../auth/participants";
import { toObjectIdString } from "../../../auth/submitInput";
import { messageText } from "../../../messages/message";
import { noticeOf } from "../../../push/notice";
import { sendPush } from "../../../push/sendPush";
import { buildMessageMail, MessageMailInput } from "./messageMail";
import { sendDashboardMailEach } from "./sendDashboardMail";

/** How many earlier messages the mail shows. */
const EARLIER_MESSAGES = 5;

/** At most this many admins get a message the office would miss. */
const MAX_ADMINS = 20;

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
    assets?: { type?: string }[];
    sentByUserId?: unknown;
  };
}

interface NamedUser {
  _id: unknown;
  firstName?: string | null;
  lastName?: string | null;
  emailAddress?: string | null;
  createdUserAuthId?: string | null;
  accessRights?: unknown;
}

/** Only people with an account get the mail; the others are invited first. */
const canGetMail = (user: NamedUser): boolean =>
  !!user.createdUserAuthId && !!user.emailAddress;

/** Mail addresses, each once (any case). */
const addressesOf = (users: NamedUser[]): string[] =>
  Array.from(
    new Set(users.map((user) => String(user.emailAddress).trim().toLowerCase()))
  );

type MessagePlace = Pick<
  SendMessageNotificationInput,
  "submitId" | "stepId" | "chatId"
>;

/**
 * Who gets a mail about a message in a step or chat: its members who may
 * read it and, for public ones, the members of the Anfrage who may read it
 * (`messageRecipientIds`) — never the sender. If nobody in the office would
 * learn of a message in a step (`officeMissesMessage`), the admins get it
 * too. Only people with an account: who has not signed up yet gets the
 * invitation first. Null if the place does not exist.
 */
export async function findMessageAudience(
  { submitId, stepId, chatId }: MessagePlace,
  senderId: string | null
) {
  const placeId = stepId ?? chatId;
  if (!placeId) return null;
  const placeModel = stepId ? Step : Chat;
  const [place, submit] = await Promise.all([
    placeModel
      .findOne({ _id: placeId, submitId }, "title visibility members")
      .lean<{
        title?: string | null;
        visibility?: string;
        members?: MemberAccessShape[];
      }>(),
    Submit.findById(submitId, `${SUBMIT_HEADING_FIELDS} members`).lean<{
      title?: string | null;
      data?: unknown;
      manual?: unknown;
      members?: MemberAccessShape[];
    }>(),
  ]);
  if (!place || !submit) return null;

  const recipientIds = messageRecipientIds({
    content: place,
    submitMembers: submit.members,
    senderDbUserId: senderId,
  });
  const [participants, sender] = await Promise.all([
    User.find(
      { _id: { $in: recipientIds } },
      "firstName lastName emailAddress createdUserAuthId accessRights"
    ).lean<NamedUser[]>(),
    senderId
      ? User.findById(
          senderId,
          "firstName lastName emailAddress accessRights"
        ).lean<NamedUser>()
      : null,
  ]);
  const recipients = participants.filter(canGetMail);
  const admins = officeMissesMessage({ sender, recipients })
    ? (
        await User.find(
          { accessRights: { $in: ADMIN_RIGHTS } },
          "emailAddress createdUserAuthId"
        )
          .limit(MAX_ADMINS)
          .lean<NamedUser[]>()
      ).filter(canGetMail)
    : [];
  return { placeId, place, submit, sender, recipients, admins };
}

/**
 * Mails everybody `findMessageAudience` finds about a new message. One mail
 * per person, so nobody sees the others' addresses. "Jetzt antworten" opens
 * the chat of the step or the chat group on the site the message was sent
 * from.
 */
export const sendMessageNotification = async (
  input: SendMessageNotificationInput
): Promise<{ sent: number; failed: number }> => {
  const nothing = { sent: 0, failed: 0 };
  const isStep = !!input.stepId;
  const audience = await findMessageAudience(
    input,
    toObjectIdString(input.message.sentByUserId)
  );
  if (!audience) return nothing;
  const { placeId, place, submit, sender, recipients, admins } = audience;
  if (!recipients.length && !admins.length) return nothing;

  const page = isStep ? `steps/${placeId}/chat` : `chats/${placeId}/messages`;
  const phones = sendPush(
    [...recipients, ...admins].map((user) => String(user._id)),
    noticeOf("message", `/submits/${input.submitId}/${page}`)
  );

  const earlier = await Message.find({
    [isStep ? "stepId" : "chatId"]: placeId,
    ...(input.message._id ? { _id: { $ne: input.message._id } } : {}),
    // Not those that were taken back.
    deletedAt: null,
  })
    .sort({ createdAt: -1 })
    .limit(EARLIER_MESSAGES)
    .populate("sentByUserId", "firstName lastName emailAddress")
    .lean<
      {
        message?: string;
        assets?: { type?: string }[];
        createdAt?: Date;
        sentByUserId?: NamedUser | null;
      }[]
    >();

  const links = dashboardLinks({
    origin: input.origin,
    locale: input.locale,
    submitId: input.submitId,
  });
  const mail: MessageMailInput = {
    place: isStep ? "step" : "chat",
    placeTitle: place.title ?? "",
    projectName: submitHeading(submit),
    senderName: personLabel(sender),
    message: messageText(input.message),
    earlier: earlier.map((entry) => ({
      senderName: personLabel(entry.sentByUserId),
      createdAt: entry.createdAt ?? "",
      message: messageText(entry),
    })),
    replyUrl: isStep ? links.stepChatUrl(placeId) : links.chatUrl(placeId),
  };

  const results = [
    await sendDashboardMailEach(
      addressesOf(recipients),
      buildMessageMail(mail)
    ),
    await sendDashboardMailEach(
      addressesOf(admins),
      buildMessageMail({ ...mail, toAdmins: true })
    ),
  ];
  await phones;
  return {
    sent: results.flatMap((result) => result.sent).length,
    failed: results.flatMap((result) => result.failed).length,
  };
};

export default sendMessageNotification;
