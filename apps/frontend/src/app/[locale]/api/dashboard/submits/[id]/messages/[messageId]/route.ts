import { NextRequest } from "next/server";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import { canDeleteMessage } from "@com.synergy/frontend-backend-dashboard/messages/message";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { askForRemoval } from "@com.synergy/frontend-backend-dashboard/storage/fileRemoval";
import { toObjectIdString } from "@com.synergy/frontend-backend-dashboard/submitInput";
import { recordChanges } from "../../../../_audit";
import { getAccessContextForUserId, json } from "../../../../_auth";
import { requireFeature } from "../../../../_features";
import { openPlaceForRead } from "../../../../_messages";
import {
  failed,
  forbidden,
  notFound,
  unauthorized,
} from "../../../../_submitWrite";
import { getAuth } from "@clerk/nextjs/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import { projectRoute } from "../../../../_company";

interface StoredMessage {
  sentByUserId: unknown;
  createdAt: Date;
  stepId?: unknown;
  chatId: unknown;
  assets?: { filePath?: string }[] | null;
  deletedAt?: Date | null;
}

/**
 * DELETE: takes a message back. Its text and its files are gone for good (the
 * files leave the storage at night); „Nachricht gelöscht“ stays. The own
 * message, admins any.
 */
async function handleDelete(
  req: NextRequest,
  { params }: { params: { id: string; messageId: string } }
) {
  const { id: submitId, messageId } = params;
  const { userId } = getAuth(req);
  if (!userId) return unauthorized();
  const off = await requireFeature("messageDelete");
  if (off) return off;
  if (!toObjectIdString(submitId) || !toObjectIdString(messageId)) {
    return notFound();
  }

  try {
    await dbConnect();
    const filter = { _id: messageId, submitId };
    const message = await Message.findOne(
      filter,
      "sentByUserId createdAt stepId chatId assets deletedAt"
    ).lean<StoredMessage>();
    if (!message) return notFound();
    const placeId = String(message.stepId ?? message.chatId);
    const gate = await openPlaceForRead(
      req,
      submitId,
      message.stepId ? { stepId: placeId } : { chatId: placeId }
    );
    if ("error" in gate) return gate.error;
    // Taken back already, e.g. in another tab.
    if (message.deletedAt) return json({ success: true });

    const ctx = await getAccessContextForUserId(userId);
    if (!canDeleteMessage(ctx, message)) {
      return forbidden("Löschen können Sie nur Ihre eigenen Nachrichten.");
    }
    await askForRemoval(
      (message.assets ?? []).flatMap((file) => file?.filePath ?? [])
    );
    await Message.updateOne(filter, {
      $set: {
        message: "",
        assets: [],
        deletedAt: new Date(),
        deletedByUserId: ctx.dbUserId,
      },
    });

    // An admin removed what somebody else wrote: that must be traceable,
    // without the text.
    if (String(message.sentByUserId) !== ctx.dbUserId) {
      await recordChanges(
        ctx,
        {
          entityType: message.stepId ? "step" : "chat",
          entityId: placeId,
          submitId,
        },
        "update",
        "value",
        [
          {
            key: "Nachricht einer anderen Person",
            before: `vom ${formatDay(message.createdAt.toISOString().slice(0, 10))}`,
            after: "gelöscht",
          },
        ]
      );
    }
    return json({ success: true });
  } catch (error) {
    return failed(error);
  }
}

export const DELETE = projectRoute(handleDelete);
