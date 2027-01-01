/**
 * Whom every new Anfrage of this company goes to, as far as they have an
 * entry here already. Without asking anybody outside, for many at once; the
 * full way is `resolveDefaultMembers` of the routes. Server only.
 */
import { ADMIN_RIGHTS } from "../auth/access";
import { normalizeEmailAddress } from "../auth/emailAddress";
import User from "../db/models/user";
import { currentCompanyId } from "../platform/companyContext";
import { membersWithRights } from "../platform/companyMembers";
import { isOperatorId } from "../platform/tenant";
import {
  companyEmailsForSubmit,
  type DefaultMemberUser,
} from "./defaultMembers";

export async function officeMembers(): Promise<DefaultMemberUser[]> {
  const filter = isOperatorId(currentCompanyId())
    ? {
        emailAddress: {
          $in: companyEmailsForSubmit().flatMap(
            (email) => normalizeEmailAddress(email) ?? []
          ),
        },
      }
    : { _id: (await membersWithRights(ADMIN_RIGHTS))[0]?.userId ?? null };
  const users = await User.find(filter, "createdUserAuthId").lean<
    { _id: unknown; createdUserAuthId?: string | null }[]
  >();
  return users.map(({ _id, createdUserAuthId }) => ({
    userUid: String(_id),
    userAuthId: createdUserAuthId ?? null,
  }));
}
