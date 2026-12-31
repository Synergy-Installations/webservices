/**
 * Who belongs to a company and what they may do there. The only place that
 * knows where this is stored: for the operator in the `User` document (as it
 * always was), for every other company in `CompanyMember`.
 *
 * Everything but `membershipsOf` works in the company of the frame. Server
 * only.
 */
import type { ClientSession, Model } from "mongoose";
import CompanyMember, {
  type CompanyMemberInterface,
} from "../db/models/companyMember";
import User from "../db/models/user";
import {
  ADMIN_RIGHTS,
  hasAnyRight,
  normalizeAccessRights,
} from "../auth/access";
import { acrossCompanies, currentCompanyId } from "./companyContext";
import { isOperatorId, OPERATOR_ID } from "./tenant";

export interface Membership {
  companyId: string;
  accessRights: string[];
  montageTeamId: string | null;
  /** „Eigene Rollen“ (builder/roles.ts); it says where the rights came from. */
  roleId: string | null;
}

/**
 * An admin of SYNERGIE, wherever they are working. Opens nothing by itself:
 * a company has to let them in (companies/supportStore.ts).
 */
export const isAdminOfOperator = (user: StoredUser): boolean =>
  hasAnyRight(user.accessRights, ADMIN_RIGHTS);

/** A member of the company of the frame. */
export type HereMember = Omit<Membership, "companyId"> & { userId: string };

/** The fields of a `User` document this needs. */
interface StoredUser {
  _id: unknown;
  accessRights?: unknown;
  montageTeamId?: unknown;
  roleId?: unknown;
}

const idOf = (value: unknown): string | null => (value ? String(value) : null);

/**
 * Somebody belongs to the operator with a right, a team or a role. Without
 * all of them they are a customer or guest, like everybody who only has an account.
 */
function operatorMembership(user: StoredUser): Membership | null {
  const accessRights = normalizeAccessRights(user.accessRights);
  const montageTeamId = idOf(user.montageTeamId);
  const roleId = idOf(user.roleId);
  return accessRights.length || montageTeamId || roleId
    ? { companyId: OPERATOR_ID, accessRights, montageTeamId, roleId }
    : null;
}

const fromMember = (
  member: Pick<
    CompanyMemberInterface,
    "tenantId" | "accessRights" | "montageTeamId" | "roleId"
  >
): Membership => ({
  companyId: member.tenantId,
  accessRights: normalizeAccessRights(member.accessRights),
  montageTeamId: idOf(member.montageTeamId),
  roleId: idOf(member.roleId),
});

const MEMBER_FIELDS = "tenantId accessRights montageTeamId roleId";

/** Every company this person belongs to, the operator first, then by age. */
export async function membershipsOf(user: StoredUser): Promise<Membership[]> {
  const members = await acrossCompanies("memberships", () =>
    CompanyMember.find({ userId: user._id, active: true }, MEMBER_FIELDS)
      .sort({ createdAt: 1, _id: 1 })
      .lean<CompanyMemberInterface[]>()
  );
  const operator = operatorMembership(user);
  return [
    ...(operator ? [operator] : []),
    ...members
      .filter((member) => !isOperatorId(member.tenantId))
      .map(fromMember),
  ];
}

/** Null: no member, so customer or guest at most. */
export async function membershipHere(
  user: StoredUser
): Promise<Membership | null> {
  if (isOperatorId(currentCompanyId())) return operatorMembership(user);
  const member = await CompanyMember.findOne(
    { userId: user._id, active: true },
    MEMBER_FIELDS
  ).lean<CompanyMemberInterface>();
  return member ? fromMember(member) : null;
}

/** Where the members of this company are stored. */
function source(): {
  model: Model<any>;
  /** Field with the Mongo `User._id`. */
  idField: "_id" | "userId";
  /** What a member needs to count. */
  isMember: Record<string, unknown>;
} {
  return isOperatorId(currentCompanyId())
    ? {
        model: User,
        idField: "_id",
        isMember: {
          $or: [
            { "accessRights.0": { $exists: true } },
            // Rights typed by hand in Atlas as a plain string ("all:*").
            { accessRights: { $type: "string", $ne: "" } },
            { montageTeamId: { $ne: null } },
            { roleId: { $type: "string" } },
          ],
        },
      }
    : { model: CompanyMember, idField: "userId", isMember: { active: true } };
}

/**
 * Model and filter to change rights and team of a person here, for
 * `setWithAudit`. Both models call the fields the same.
 */
export function memberDocument(userId: string): {
  model: Model<any>;
  filter: Record<string, unknown>;
} {
  const { model, idField } = source();
  return {
    model,
    filter:
      idField === "_id" ? { _id: userId } : { [idField]: userId, active: true },
  };
}

async function findMembers(
  filter: Record<string, unknown>
): Promise<HereMember[]> {
  const { model, idField, isMember } = source();
  const docs = await model
    .find(
      { $and: [isMember, filter] },
      { [idField]: 1, accessRights: 1, montageTeamId: 1, roleId: 1 }
    )
    // The longest here first: the first admin stands for the company.
    .sort({ createdAt: 1, _id: 1 })
    .lean<Record<string, unknown>[]>();
  return docs.map((doc) => ({
    userId: String(doc[idField]),
    accessRights: normalizeAccessRights(doc.accessRights),
    montageTeamId: idOf(doc.montageTeamId),
    roleId: idOf(doc.roleId),
  }));
}

/** Everybody who belongs to this company. */
export const listMembers = () => findMembers({});

/** Members with one of these rights (matches arrays and typed strings). */
export const membersWithRights = (rights: readonly string[]) =>
  findMembers({ accessRights: { $in: rights } });

/** Members of these Montageteams. */
export const membersOfTeams = (teamIds: readonly unknown[]) =>
  teamIds.length
    ? findMembers({ montageTeamId: { $in: teamIds } })
    : Promise.resolve([]);

/** Members with one of these roles of the company. */
export const membersWithRoles = (roleIds: readonly string[]) =>
  roleIds.length
    ? findMembers({ roleId: { $in: roleIds } })
    : Promise.resolve([]);

/** Rights and role of a member, after a change of the role itself. */
export async function setMemberRole(
  userId: string,
  roleId: string | null,
  accessRights: string[]
): Promise<void> {
  const { model, filter } = memberDocument(userId);
  await model.updateOne(filter, { $set: { roleId, accessRights } });
}

/** The members among these people, by Mongo `User._id`. */
export async function membersById(
  userIds: readonly unknown[]
): Promise<Map<string, Omit<Membership, "companyId">>> {
  if (!userIds.length) return new Map();
  const { idField } = source();
  const members = await findMembers({ [idField]: { $in: userIds } });
  return new Map(members.map(({ userId, ...member }) => [userId, member]));
}

/** Is there another full admin? The last one must not lose the right. */
export async function hasOtherAdmin(userId: string): Promise<boolean> {
  const admins = await membersWithRights(ADMIN_RIGHTS);
  return admins.some((admin) => admin.userId !== userId);
}

/**
 * Puts somebody into a Montageteam; whoever was no member becomes one.
 * False if there is no such person or it was not saved.
 */
export async function joinTeam(
  userId: string,
  montageTeamId: unknown,
  session?: ClientSession
): Promise<boolean> {
  const { model, filter } = memberDocument(userId);
  const saved = await model
    .findOneAndUpdate(
      filter,
      { $set: { montageTeamId } },
      { new: true, session }
    )
    .lean<{ montageTeamId?: unknown }>();
  if (saved) return idOf(saved.montageTeamId) === idOf(montageTeamId);
  if (isOperatorId(currentCompanyId())) return false;
  // Not here yet, or left once: the rights of that time do not come back.
  await CompanyMember.updateOne(
    { userId },
    { $set: { montageTeamId, accessRights: [], roleId: null, active: true } },
    { upsert: true, session }
  );
  return true;
}

/**
 * Makes somebody a member with these rights, also if they left once: what
 * they had then does not come back.
 */
export async function addMember(
  userId: string,
  given: { accessRights: string[]; montageTeamId?: string | null }
): Promise<void> {
  const fields = {
    accessRights: given.accessRights,
    montageTeamId: given.montageTeamId ?? null,
  };
  if (isOperatorId(currentCompanyId())) {
    await User.updateOne(
      { _id: userId },
      // From now on the rights are looked after here, not at Clerk.
      { $set: { ...fields, accessRightsSyncedAt: new Date() } }
    );
    return;
  }
  await CompanyMember.updateOne(
    { userId },
    { $set: { ...fields, active: true } },
    { upsert: true }
  );
}

/** Takes rights and team; the person is a guest here at most. */
export async function removeMember(userId: string): Promise<void> {
  const none = { accessRights: [], montageTeamId: null };
  if (isOperatorId(currentCompanyId())) {
    await User.updateOne(
      { _id: userId },
      { $set: { ...none, accessRightsSyncedAt: new Date() } }
    );
    return;
  }
  await CompanyMember.updateOne(
    { userId },
    { $set: { ...none, active: false } }
  );
}
