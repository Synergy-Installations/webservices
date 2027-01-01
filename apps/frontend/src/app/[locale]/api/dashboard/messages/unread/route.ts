import { NextRequest } from "next/server";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import MessageRead from "@com.synergy/frontend-backend-dashboard/models/messageRead";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import {
  countUnread,
  placeOf,
  type UnreadBySubmit,
  type UnreadMessage,
  unreadSince,
} from "@com.synergy/frontend-backend-dashboard/messages/unread";
import { findSample } from "@com.synergy/frontend-backend-dashboard/portal/sampleProject";
import { getClerkEmailAddresses, json, requireUser } from "../../_auth";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { requireFeature } from "../../_features";
import { inOtherCompanies } from "../../_ownProjects";
import { inReadableSubmits, readablePlaces } from "../../_readableMessages";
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
    let emailAddresses: Promise<string[]> | null = null;
    const getEmailAddresses = () =>
      (emailAddresses ??= getClerkEmailAddresses(ctx.userId));
    const [own, elsewhere] = await Promise.all([
      unreadFor(ctx, getEmailAddresses),
      inOtherCompanies(ctx, getEmailAddresses, async (guest) =>
        (await isFeatureOn("unreadMessages"))
          ? unreadFor(guest, getEmailAddresses)
          : {}
      ),
    ]);
    return json({
      success: true,
      data: Object.assign(own, ...elsewhere.map(({ result }) => result)),
    });
  } catch (error) {
    return failed(error);
  }
}

/** In the company of the frame, by Anfrage. */
async function unreadFor(
  ctx: AccessContext,
  getEmailAddresses: () => Promise<string[]>
): Promise<UnreadBySubmit> {
  // What somebody tries out in the sample project is news to nobody.
  const sampleId = await findSample();
  const messages = await Message.find(
    {
      createdAt: { $gt: unreadSince(new Date()) },
      sentByUserId: { $ne: ctx.dbUserId },
      deletedAt: null,
      $and: [
        await inReadableSubmits(ctx, getEmailAddresses),
        sampleId ? { submitId: { $ne: sampleId } } : {},
      ],
    },
    "submitId stepId chatId createdAt"
  ).lean<UnreadMessage[]>();
  const places = Array.from(new Set(messages.map(placeOf)));
  if (!places.length) return {};

  const [reads, readable] = await Promise.all([
    MessageRead.find(
      { dbUserId: ctx.dbUserId, placeId: { $in: places } },
      "placeId readAt"
    ).lean<{ placeId: unknown; readAt: Date }[]>(),
    readablePlaces(ctx, places),
  ]);
  return countUnread(messages, reads, readable);
}

export const GET = companyRoute(handleGet);
