import { NextRequest } from "next/server";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import MessageRead from "@com.synergy/frontend-backend-dashboard/models/messageRead";
import {
  countUnread,
  placeOf,
  type UnreadMessage,
  unreadSince,
} from "@com.synergy/frontend-backend-dashboard/messages/unread";
import { json, requireUser } from "../../_auth";
import { requireFeature } from "../../_features";
import { inReadableSubmits, readablePlaces } from "../../_readableMessages";
import { failed } from "../../_submitWrite";

/**
 * GET: how many messages the user has not read, by Anfrage, conversation and
 * step — once for the whole dashboard, whatever the number of Anfragen. Only
 * from what the user may read.
 */
export async function GET(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const off = await requireFeature("unreadMessages");
  if (off) return off;

  try {
    const messages = await Message.find(
      {
        createdAt: { $gt: unreadSince(new Date()) },
        sentByUserId: { $ne: ctx.dbUserId },
        deletedAt: null,
        ...(await inReadableSubmits(ctx)),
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
      readablePlaces(ctx, places),
    ]);
    return json({
      success: true,
      data: countUnread(messages, reads, readable),
    });
  } catch (error) {
    return failed(error);
  }
}
