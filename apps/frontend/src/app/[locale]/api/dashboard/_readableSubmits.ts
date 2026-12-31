import {
  type AccessContext,
  hasAnyRight,
} from "@com.synergy/frontend-backend-dashboard/access";
import { emailAddressRegex } from "@com.synergy/frontend-backend-dashboard/invitations";
import { toObjectId } from "./_memberAccounts";

/** Old Anfragen keep the address of the customer as it was typed in. */
export const bySender = (addresses: readonly string[]) =>
  addresses.map((address) => ({ emailAddress: emailAddressRegex(address) }));

/**
 * Mongo filter for the Anfragen a user may read — the rule of `canReadSubmit`
 * for a whole list. Montage-admins need every Anfrage to plan Montagetermine.
 */
export async function readableSubmitsFilter(
  ctx: AccessContext,
  /** Verified addresses only; asked for only if they matter. */
  getEmailAddresses: () => Promise<string[]>
): Promise<Record<string, unknown>> {
  if (
    ctx.isMontageAdmin ||
    hasAnyRight(ctx.accessRights, ["all:*", "all:submits"])
  ) {
    return {};
  }
  return {
    $or: [
      // Members are stored with the Clerk id (userAuthId) and the Mongo user
      // id (userUid). People invited before they had an account only have the
      // user id, stored as string or ObjectId. Only with "Lesen".
      { members: { $elemMatch: { userAuthId: ctx.userId, rights: "read" } } },
      {
        members: {
          $elemMatch: {
            userUid: { $in: [ctx.dbUserId, toObjectId(ctx.dbUserId)] },
            rights: "read",
          },
        },
      },
      ...bySender(await getEmailAddresses()),
    ],
  };
}
