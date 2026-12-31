import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  type AccessContext,
  canReadAllSubmitContent,
  readableContentFilter,
} from "@com.synergy/frontend-backend-dashboard/access";
import { getClerkEmailAddresses } from "./_auth";
import { toObjectId } from "./_memberAccounts";
import { readableSubmitsFilter } from "./_readableSubmits";

/**
 * For a query over the messages of all Anfragen in the company of the frame:
 * only of those the person of `ctx` may read.
 */
export async function inReadableSubmits(
  ctx: AccessContext,
  getEmailAddresses: () => Promise<string[]> = () =>
    getClerkEmailAddresses(ctx.userId)
): Promise<Record<string, unknown>> {
  const submits = await readableSubmitsFilter(ctx, getEmailAddresses);
  const seesAllSubmits = !Object.keys(submits).length;
  return seesAllSubmits
    ? {}
    : { submitId: { $in: await Submit.distinct("_id", submits) } };
}

/** Which of these conversations and steps the person may read; null: all. */
export async function readablePlaces(
  ctx: AccessContext,
  places: string[]
): Promise<Set<string> | null> {
  if (canReadAllSubmitContent(ctx, "messages")) return null;
  const filter = {
    _id: { $in: places },
    ...readableContentFilter(ctx, toObjectId),
  };
  const found = await Promise.all([
    Chat.distinct("_id", filter),
    Step.distinct("_id", filter),
  ]);
  return new Set(found.flat().map(String));
}
