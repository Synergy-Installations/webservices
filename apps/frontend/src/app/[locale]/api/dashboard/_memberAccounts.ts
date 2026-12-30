import { Types } from "mongoose";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import Invitation from "@com.synergy/frontend-backend-dashboard/invitation";
import {
  emailAddressRegex,
  memberLinkUpdate,
  normalizeEmailAddress,
} from "@com.synergy/frontend-backend-dashboard/invitations";

/** Mongo user ids may be stored as string or ObjectId in member lists. */
export function toObjectId(id: string): unknown {
  return Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : id;
}

/**
 * An account just took over a user that was created before it existed (by
 * an invitation or the funnel). Member entries of that user, and of other
 * users created for the same (verified) e-mail address that no account has
 * taken over, get the Clerk id, so every check finds the member by either
 * id. Their open invitations count as accepted.
 *
 * Never fails the sign-in: errors only go to the server log.
 */
export async function linkMemberEntries(
  dbUserId: string,
  clerkUserId: string,
  verifiedEmailAddress?: string | null
): Promise<void> {
  try {
    const ids = new Set<string>([dbUserId]);
    if (verifiedEmailAddress) {
      const others = await User.find(
        {
          emailAddress: emailAddressRegex(verifiedEmailAddress.trim()),
          createdUserAuthId: null,
        },
        "_id"
      ).lean<{ _id: unknown }[]>();
      for (const other of others) ids.add(String(other._id));
    }
    const { filter, update, options } = memberLinkUpdate(
      Array.from(ids),
      clerkUserId,
      toObjectId
    );
    await Promise.all(
      [Submit, Step, Chat, Vault].map((model) =>
        model.updateMany(filter, update, options)
      )
    );
    await Invitation.updateMany(
      {
        userUid: { $in: Array.from(ids).map(toObjectId) },
        status: "pending",
      },
      { $set: { status: "accepted" } }
    );
  } catch (error) {
    console.error("LINK_MEMBER_ENTRIES_FAILED", dbUserId, error);
  }
}

/**
 * The customer's user: an account with this e-mail address, else the user
 * the form created for it (the newest). Null without address or user.
 */
export async function findCustomerId(
  emailAddress: string | null | undefined
): Promise<string | null> {
  const address = normalizeEmailAddress(emailAddress ?? "");
  if (!address) return null;
  const users = await User.find(
    { emailAddress: emailAddressRegex(address) },
    "_id createdUserAuthId"
  )
    .sort({ _id: -1 })
    .limit(10)
    .lean<{ _id: unknown; createdUserAuthId?: string | null }[]>();
  const user = users.find((entry) => !!entry.createdUserAuthId) ?? users[0];
  return user ? String(user._id) : null;
}
