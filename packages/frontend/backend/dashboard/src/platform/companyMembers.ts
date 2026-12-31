/**
 * Who belongs to a company and what they may do there. The only place that
 * knows where this is stored: for the operator in the `User` document (as it
 * always was), for every other company in `CompanyMember`.
 *
 * Everything but `membershipsOf` works in the company of the frame. Server
 * only.
 */
import type { ClientSession, Model } from "mongoose";
import CompanyModel, { type CompanyInterface } from "../db/models/company";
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
  /** Has to sign in with the account of the company first. */
  isShutOut?: true;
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
export interface StoredUser {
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
    "tenantId" | "accessRights" | "montageTeamId" | "roleId" | "isShutOut"
  >
): Membership => ({
  companyId: member.tenantId,
  accessRights: normalizeAccessRights(member.accessRights),
  montageTeamId: idOf(member.montageTeamId),
  roleId: idOf(member.roleId),
  ...(member.isShutOut ? { isShutOut: true } : {}),
});

const MEMBER_FIELDS = "tenantId accessRights montageTeamId roleId isShutOut";

/**
 * Every company this person belongs to, the operator first, then by age.
 * Those they cannot get into at the end.
 */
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
      .map(fromMember)
      .sort((a, b) => Number(!!a.isShutOut) - Number(!!b.isShutOut)),
  ];
}

/** Null: no member, so customer or guest at most. */
export async function membershipHere(
  user: StoredUser
): Promise<Membership | null> {
  if (isOperatorId(currentCompanyId())) return operatorMembership(user);
  const member = await CompanyMember.findOne(
    { userId: user._id, active: true, isShutOut: { $ne: true } },
    MEMBER_FIELDS
  ).lean<CompanyMemberInterface>();
  return member ? fromMember(member) : null;
}

/** A member of this company who did not come with its account. */
export const isShutOutHere = async (user: StoredUser): Promise<boolean> =>
  !isOperatorId(currentCompanyId()) &&
  !!(await CompanyMember.exists({
    userId: user._id,
    active: true,
    isShutOut: true,
  }));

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
  await settleSignIn();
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

/**
 * Is there another full admin? The last one must not lose the right. One who
 * does not get in is none.
 */
export async function hasOtherAdmin(userId: string): Promise<boolean> {
  const admins = isOperatorId(currentCompanyId())
    ? await membersWithRights(ADMIN_RIGHTS)
    : await findMembers({
        accessRights: { $in: ADMIN_RIGHTS },
        isShutOut: { $ne: true },
      });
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
  await settleSignIn(session);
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
  await settleSignIn();
}

/** Takes rights and team; the person is a guest here at most. */
export async function removeMember(
  userId: string,
  /** They lost the account of the company; see `mayReturn` of the model. */
  { mayReturn = false }: { mayReturn?: boolean } = {}
): Promise<void> {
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
    {
      $set: {
        ...none,
        active: false,
        ...(mayReturn ? { mayReturn } : {}),
      },
      $unset: {
        viaCompany: 1,
        isShutOut: 1,
        ...(mayReturn ? {} : { mayReturn: 1 }),
      },
    }
  );
  await settleSignIn();
}

/* „Anmelden mit dem Firmenkonto“ -------------------------------------- */

/**
 * After members, rights or the rule changed: who has to come with the
 * account of the company but never did is shut out, everybody else is not.
 * At least one admin keeps another way in, the longest here if nobody chosen
 * is left. Does nothing in companies without the rule.
 */
export async function settleSignIn(session?: ClientSession): Promise<void> {
  const companyId = currentCompanyId();
  if (isOperatorId(companyId)) return;
  const company = await CompanyModel.findById(companyId, "signIn", {
    session,
  }).lean<Pick<CompanyInterface, "signIn">>();
  if (!company?.signIn?.only) return;
  const admins = (await membersWithRights(ADMIN_RIGHTS)).map(
    ({ userId }) => userId
  );
  const chosen = company.signIn.emergencyIds.map(String);
  const left = chosen.filter((id) => admins.includes(id));
  const emergencyIds = left.length ? left : admins.slice(0, 1);
  if (emergencyIds.join() !== chosen.join()) {
    await CompanyModel.updateOne(
      { _id: companyId },
      { $set: { "signIn.emergencyIds": emergencyIds } },
      { session }
    );
  }
  await shutOut(emergencyIds, session);
}

/** Everybody but these and those who came with the account. */
export async function shutOut(
  emergencyIds: readonly string[],
  session?: ClientSession
): Promise<void> {
  await CompanyMember.updateMany(
    {
      active: true,
      viaCompany: { $ne: true },
      userId: { $nin: emergencyIds },
    },
    { $set: { isShutOut: true } },
    { session }
  );
  await CompanyMember.updateMany(
    {
      isShutOut: true,
      $or: [{ viaCompany: true }, { userId: { $in: emergencyIds } }],
    },
    { $unset: { isShutOut: 1 } },
    { session }
  );
}

/** The rule is gone: nobody is shut out any more. */
export async function letEverybodyIn(): Promise<void> {
  await CompanyMember.updateMany(
    { isShutOut: true },
    { $unset: { isShutOut: 1 } }
  );
}

/** The company no longer has accounts: everybody is a member like before. */
export async function forgetCompanyAccounts(): Promise<void> {
  await letEverybodyIn();
  await CompanyMember.updateMany(
    { viaCompany: true },
    { $unset: { viaCompany: 1 } }
  );
}

/**
 * Somebody came with the account of the company. "joined": a new member with
 * these rights; "known": was one already, with the rights they have;
 * "keptOut": an admin took them out, and only an admin brings them back.
 */
export async function joinViaCompany(
  userId: string,
  accessRights: string[],
  /** Asked before somebody new becomes a member. */
  hasRoom: () => Promise<boolean>
): Promise<"joined" | "known" | "keptOut" | "noRoom"> {
  const member = await CompanyMember.findOne(
    { userId },
    "active viaCompany isShutOut mayReturn"
  ).lean<CompanyMemberInterface>();
  if (member?.active) {
    if (!member.viaCompany || member.isShutOut) {
      await CompanyMember.updateOne(
        { userId, active: true },
        { $set: { viaCompany: true }, $unset: { isShutOut: 1 } }
      );
    }
    return "known";
  }
  if (member && !member.mayReturn) return "keptOut";
  if (!(await hasRoom())) return "noRoom";
  await CompanyMember.updateOne(
    // Two messages at once: the second finds a member, or fails and is sent
    // again.
    { userId, active: { $ne: true } },
    {
      $set: {
        accessRights,
        montageTeamId: null,
        roleId: null,
        active: true,
        viaCompany: true,
      },
      $unset: { mayReturn: 1, isShutOut: 1 },
    },
    { upsert: true }
  );
  return "joined";
}

/** Does this member come with the account of the company? */
export const comesViaCompany = async (userId: string): Promise<boolean> =>
  !!(await CompanyMember.exists({ userId, active: true, viaCompany: true }));

/** The members of this company who do, by Mongo `User._id`. */
export const membersComingViaCompany = async (): Promise<Set<string>> =>
  isOperatorId(currentCompanyId())
    ? new Set()
    : new Set(
        (
          await CompanyMember.distinct("userId", {
            active: true,
            viaCompany: true,
          })
        ).map(String)
      );

/**
 * Companies this person belongs to through their account there, or is shut
 * out of for want of one.
 */
export const companiesByAccount = (
  userId: unknown,
  how: "viaCompany" | "isShutOut"
): Promise<string[]> =>
  acrossCompanies("memberships", () =>
    CompanyMember.distinct("tenantId", { userId, active: true, [how]: true })
  );
