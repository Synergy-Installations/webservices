/** Who the customer of an Anfrage is. Server only. */
import { emailAddressRegex, normalizeEmailAddress } from "../auth/invitations";
import User from "../db/models/user";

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
