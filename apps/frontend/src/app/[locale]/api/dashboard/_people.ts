import { isValidObjectId } from "mongoose";
import User from "@com.synergy/frontend-backend-dashboard/user";
import {
  listMembers,
  membersById,
} from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import type { CompanyPerson } from "@com.synergy/frontend-backend-dashboard/companies/people";

const FIELDS = "firstName lastName emailAddress createdUserAuthId createdAt";

interface StoredPerson {
  _id: unknown;
  firstName?: string | null;
  lastName?: string | null;
  emailAddress?: string | null;
  createdUserAuthId?: string | null;
  createdAt?: Date;
}

/** Everybody who works in the company of the frame, by name. */
export async function loadPeople(): Promise<CompanyPerson[]> {
  const members = await listMembers();
  const users = await User.find(
    { _id: { $in: members.map(({ userId }) => userId) } },
    FIELDS
  ).lean<StoredPerson[]>();
  const known = new Map(users.map((user) => [String(user._id), user]));
  return members
    .flatMap(({ userId, accessRights, montageTeamId }) => {
      const user = known.get(userId);
      return user ? [toPerson(user, accessRights, montageTeamId)] : [];
    })
    .sort((a, b) =>
      (a.lastName || a.firstName || a.emailAddress).localeCompare(
        b.lastName || b.firstName || b.emailAddress,
        "de"
      )
    );
}

const toPerson = (
  user: StoredPerson,
  accessRights: string[],
  montageTeamId: string | null
): CompanyPerson => ({
  _id: String(user._id),
  firstName: user.firstName ?? null,
  lastName: user.lastName ?? null,
  emailAddress: user.emailAddress ?? "",
  accessRights,
  montageTeamId,
  hasAccount: !!user.createdUserAuthId,
});

/** A member of this company with their account; null for everybody else. */
export async function findPerson(
  id: string
): Promise<{ person: CompanyPerson; userAuthId: string | null } | null> {
  if (!isValidObjectId(id)) return null;
  const member = (await membersById([id])).get(id);
  if (!member) return null;
  const user = await User.findById(id, FIELDS).lean<StoredPerson>();
  return (
    user && {
      person: toPerson(user, member.accessRights, member.montageTeamId),
      userAuthId: user.createdUserAuthId ?? null,
    }
  );
}

/** „Vorname Nachname“ of the user; empty without a name. */
export async function nameOf(dbUserId: string): Promise<string> {
  const user = await User.findById(dbUserId, "firstName lastName").lean<{
    firstName?: string | null;
    lastName?: string | null;
  }>();
  return [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim();
}
