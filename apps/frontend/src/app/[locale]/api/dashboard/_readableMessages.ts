import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  type AccessContext,
  canReadAllSubmitContent,
} from "@com.synergy/frontend-backend-dashboard/access";
import { getClerkEmailAddresses, readableContentFilterFor } from "./_auth";
import { readableSubmitsFilter } from "./_readableSubmits";

/** For a query over the messages of all Anfragen: only of readable ones. */
export async function inReadableSubmits(
  ctx: AccessContext
): Promise<Record<string, unknown>> {
  const submits = await readableSubmitsFilter(ctx, () =>
    getClerkEmailAddresses(ctx.userId)
  );
  const seesAllSubmits = !Object.keys(submits).length;
  return seesAllSubmits
    ? {}
    : { submitId: { $in: await Submit.distinct("_id", submits) } };
}

/** Which of these conversations and steps the user may read; null: all. */
export async function readablePlaces(
  ctx: AccessContext,
  places: string[]
): Promise<Set<string> | null> {
  if (canReadAllSubmitContent(ctx, "messages")) return null;
  const filter = {
    _id: { $in: places },
    ...(await readableContentFilterFor(ctx.userId)),
  };
  const found = await Promise.all([
    Chat.distinct("_id", filter),
    Step.distinct("_id", filter),
  ]);
  return new Set(found.flat().map(String));
}
