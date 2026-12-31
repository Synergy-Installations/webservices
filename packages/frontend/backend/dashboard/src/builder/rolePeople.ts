/** What a change of the roles means for the people who have them. Server only. */
import { ADMIN_RIGHTS, hasAnyRight } from "../auth/access";
import {
  type HereMember,
  membersWithRights,
  membersWithRoles,
  setMemberRole,
} from "../platform/companyMembers";
import {
  mayGrant,
  removedRoles,
  type RoleSetup,
  rightsWithRole,
  rolesWithNewRights,
} from "./roles";

/** Rights of a person that were changed along with their role. */
export interface ChangedPerson {
  userId: string;
  before: string[];
  after: string[];
}

export const LAST_ADMIN =
  "Mindestens ein Administrator muss bleiben. Geben Sie zuerst jemand anderem dieses Recht.";

/** Errors by „<id>.rights“. */
export async function checkRoles(
  before: RoleSetup,
  after: RoleSetup,
  granterRights: readonly string[]
): Promise<Record<string, string> | null> {
  const errors: Record<string, string> = {};
  for (const role of after.roles) {
    const old = before.roles.find(({ id }) => id === role.id);
    const added = role.rights.filter((right) => !old?.rights.includes(right));
    if (!mayGrant(granterRights, added)) {
      errors[`${role.id}.rights`] =
        "Sie können nur Rechte vergeben, die Sie selbst haben.";
    }
  }
  // Would nobody be left who can undo it?
  const losing = rolesWithNewRights(before, after).filter(
    ({ rights }) => !hasAnyRight(rights, ADMIN_RIGHTS)
  );
  if (losing.length) {
    const ids = losing.map(({ id }) => id);
    const admins = await membersWithRights(ADMIN_RIGHTS);
    const stays = admins.some(({ roleId }) => !roleId || !ids.includes(roleId));
    const loses = admins.find(({ roleId }) => roleId && ids.includes(roleId));
    if (loses && !stays) errors[`${loses.roleId}.rights`] = LAST_ADMIN;
  }
  return Object.keys(errors).length ? errors : null;
}

/** Writes the new rights to everybody who has one of the changed roles. */
export async function followRoles(
  before: RoleSetup,
  after: RoleSetup
): Promise<ChangedPerson[]> {
  const changed = rolesWithNewRights(before, after);
  const removed = removedRoles(before, after).map(({ id }) => id);
  const people: HereMember[] = await membersWithRoles([
    ...changed.map(({ id }) => id),
    ...removed,
  ]);
  const result: ChangedPerson[] = [];
  for (const { userId, accessRights, roleId } of people) {
    const role = changed.find(({ id }) => id === roleId);
    // Without the role they keep what they may do.
    const next = role ? rightsWithRole(accessRights, role) : accessRights;
    await setMemberRole(userId, role ? role.id : null, next);
    if (role) result.push({ userId, before: accessRights, after: next });
  }
  return result;
}
