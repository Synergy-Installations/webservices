import { NextRequest } from "next/server";
import MessageRead from "@com.synergy/frontend-backend-dashboard/models/messageRead";
import { readNotices } from "@com.synergy/frontend-backend-dashboard/daily/noticeStore";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { readUpTo } from "@com.synergy/frontend-backend-dashboard/messages/unread";
import { toObjectIdString } from "@com.synergy/frontend-backend-dashboard/submitInput";
import { getAccessContextForUserId, json } from "../../../../_auth";
import { requireFeature } from "../../../../_features";
import {
  type MessagePlace,
  openPlaceForRead,
  placeIdOf,
} from "../../../../_messages";
import { badRequest, failed, readJsonBody } from "../../../../_submitWrite";
import { projectRoute } from "../../../../_company";

/**
 * POST { chatId or stepId, upTo }: the user has opened the conversation and
 * seen the messages up to `upTo` (time of the newest one on the screen).
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const body = (await readJsonBody(req)) as Record<string, unknown> | null;
  const chatId = toObjectIdString(body?.chatId);
  const stepId = toObjectIdString(body?.stepId);
  const place: MessagePlace | null = chatId
    ? { chatId }
    : stepId
      ? { stepId }
      : null;
  const readAt = readUpTo(body?.upTo, new Date());
  if (!place || !readAt) return badRequest();

  const gate = await openPlaceForRead(req, params.id, place);
  if ("error" in gate) return gate.error;
  try {
    const { dbUserId } = await getAccessContextForUserId(gate.userId);
    const hasBell = await isFeatureOn("notificationCenter");
    if (hasBell) await readNotices(dbUserId, { about: placeIdOf(place) });
    const off = await requireFeature("unreadMessages");
    if (off) return hasBell ? json({ success: true }) : off;
    const write = () =>
      MessageRead.updateOne(
        { dbUserId, placeId: placeIdOf(place) },
        { $max: { readAt }, $setOnInsert: { submitId: params.id } },
        { upsert: true }
      );
    await write().catch((error: { code?: number }) => {
      // Two tabs at the same moment: the entry is there now.
      if (error?.code !== 11000) throw error;
      return write();
    });
    return json({ success: true });
  } catch (error) {
    return failed(error);
  }
}

export const POST = projectRoute(handlePost, { inReadOnly: true });
