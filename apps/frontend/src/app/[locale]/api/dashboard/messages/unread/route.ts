import { NextRequest } from "next/server";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import MessageRead from "@com.synergy/frontend-backend-dashboard/models/messageRead";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { canReadAllSubmitContent } from "@com.synergy/frontend-backend-dashboard/access";
import {
  countUnread,
  placeOf,
  type UnreadMessage,
  unreadSince,
} from "@com.synergy/frontend-backend-dashboard/messages/unread";
import {
  getClerkEmailAddresses,
  json,
  readableContentFilterFor,
  requireUser,
} from "../../_auth";
import { requireFeature } from "../../_features";
import { readableSubmitsFilter } from "../../_readableSubmits";
import { failed } from "../../_submitWrite";
import { companyRoute } from "../../_company";

/**
 * GET: how many messages the user has not read, by Anfrage, conversation and
 * step — once for the whole dashboard, whatever the number of Anfragen. Only
 * from what the user may read.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const off = await requireFeature("unreadMessages");
  if (off) return off;

  try {
    const submits = await readableSubmitsFilter(ctx, () =>
      getClerkEmailAddresses(ctx.userId)
    );
    const seesAllSubmits = !Object.keys(submits).length;
    const messages = await Message.find(
      {
        createdAt: { $gt: unreadSince(new Date()) },
        sentByUserId: { $ne: ctx.dbUserId },
        deletedAt: null,
        ...(seesAllSubmits
          ? {}
          : { submitId: { $in: await Submit.distinct("_id", submits) } }),
      },
      "submitId stepId chatId createdAt"
    ).lean<UnreadMessage[]>();
    const places = Array.from(new Set(messages.map(placeOf)));
    if (!places.length) return json({ success: true, data: {} });

    const [reads, readable] = await Promise.all([
      MessageRead.find(
        { dbUserId: ctx.dbUserId, placeId: { $in: places } },
        "placeId readAt"
      ).lean<{ placeId: unknown; readAt: Date }[]>(),
      canReadAllSubmitContent(ctx, "messages")
        ? null
        : readablePlaces(ctx.userId, places),
    ]);
    return json({
      success: true,
      data: countUnread(messages, reads, readable),
    });
  } catch (error) {
    return failed(error);
  }
}

/** Which of these conversations and steps the user may read. */
async function readablePlaces(
  userId: string,
  places: string[]
): Promise<Set<string>> {
  const filter = {
    _id: { $in: places },
    ...(await readableContentFilterFor(userId)),
  };
  const found = await Promise.all([
    Chat.distinct("_id", filter),
    Step.distinct("_id", filter),
  ]);
  return new Set(found.flat().map(String));
}

export const GET = companyRoute(handleGet);
