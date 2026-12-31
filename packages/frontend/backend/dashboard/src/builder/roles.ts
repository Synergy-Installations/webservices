/**
 * „Eigene Rollen“: rights under a name a company gave them. Pure, for the
 * server and the browser.
 *
 * What somebody may do is always decided by the rights stored with them
 * (platform/companyMembers.ts). A role writes them there: when it is given to
 * somebody, and for everybody who has it when it changes.
 */
import {
  ACCESS_RIGHT_LABELS,
  hasAnyRight,
  KNOWN_ACCESS_RIGHTS,
  type KnownAccessRight,
  normalizeAccessRights,
} from "../auth/access";
import { asWritten, type Translate } from "../language/translate";
import type { NamedChange } from "../platform/features";
import { isObject, readText } from "../platform/inputs";

export interface OwnRole {
  id: string;
  name: string;
  /** In a sentence, for the list of roles. */
  description: string;
  rights: KnownAccessRight[];
}

export interface RoleSetup {
  roles: OwnRole[];
}

export const ROLE_LIMITS = { roles: 30, name: 40, description: 200 } as const;

const ID = /^[a-z0-9-]{1,40}$/;

const knownRights = (value: unknown): KnownAccessRight[] =>
  KNOWN_ACCESS_RIGHTS.filter(
    (right) => Array.isArray(value) && value.includes(right)
  );

function readRole(value: unknown): OwnRole | null {
  if (!isObject(value) || typeof value.id !== "string" || !ID.test(value.id)) {
    return null;
  }
  return {
    id: value.id,
    name: readText(value.name),
    description: readText(value.description),
    rights: knownRights(value.rights),
  };
}

export function readRoleSetup(stored: unknown): RoleSetup {
  const list =
    isObject(stored) && Array.isArray(stored.roles) ? stored.roles : [];
  const ids = new Set<string>();
  return {
    roles: list.flatMap((entry) => {
      const role = readRole(entry);
      if (!role || !role.name || ids.has(role.id)) return [];
      ids.add(role.id);
      return [role];
    }),
  };
}

/** Errors by „<id>.<what>“. */
export function parseRoleSetup(
  body: unknown
): { value: RoleSetup } | { errors: Record<string, string> } {
  const list = isObject(body) && Array.isArray(body.roles) ? body.roles : null;
  if (!list) return { errors: { roles: "Bitte die Eingaben prüfen." } };
  const errors: Record<string, string> = {};
  if (list.length > ROLE_LIMITS.roles) {
    errors.roles = `Höchstens ${ROLE_LIMITS.roles} Rollen.`;
  }
  const names = new Set<string>();
  const ids = new Set<string>();
  const roles = list.flatMap((entry): OwnRole[] => {
    const role = readRole(entry);
    if (!role || ids.has(role.id)) {
      errors.roles = "Eine Rolle passt nicht. Bitte neu anlegen.";
      return [];
    }
    ids.add(role.id);
    const name = role.name.toLowerCase();
    if (!name) errors[`${role.id}.name`] = "Bitte einen Namen eintragen.";
    else if (names.has(name)) {
      errors[`${role.id}.name`] = "Diesen Namen gibt es schon.";
    } else if (name.length > ROLE_LIMITS.name) {
      errors[`${role.id}.name`] =
        `Bitte höchstens ${ROLE_LIMITS.name} Zeichen.`;
    }
    names.add(name);
    if (role.description.length > ROLE_LIMITS.description) {
      errors[`${role.id}.description`] =
        `Bitte höchstens ${ROLE_LIMITS.description} Zeichen.`;
    }
    const sent = isObject(entry) ? entry.rights : null;
    if (!Array.isArray(sent) || sent.length !== role.rights.length) {
      errors[`${role.id}.rights`] = "Ein Recht ist unbekannt.";
    }
    return [role];
  });
  return Object.keys(errors).length ? { errors } : { value: { roles } };
}

/** Everything this person may hand out: what they have, admins everything. */
export function mayGrant(
  granterRights: readonly string[],
  rights: readonly string[]
): boolean {
  return (
    hasAnyRight(granterRights, ["all:*"]) ||
    rights.every((right) => granterRights.includes(right))
  );
}

/**
 * The rights of a person with this role. Rights from the time before the
 * user management stay, as with the templates.
 */
export function rightsWithRole(current: unknown, role: OwnRole): string[] {
  const known: readonly string[] = KNOWN_ACCESS_RIGHTS;
  return [
    ...normalizeAccessRights(current).filter((right) => !known.includes(right)),
    ...role.rights,
  ];
}

/** Roles whose rights are not the same any more. */
export const rolesWithNewRights = (before: RoleSetup, after: RoleSetup) =>
  after.roles.filter((role) => {
    const old = before.roles.find(({ id }) => id === role.id);
    return old && old.rights.join() !== role.rights.join();
  });

export const removedRoles = (before: RoleSetup, after: RoleSetup) =>
  before.roles.filter(({ id }) => !after.roles.some((role) => role.id === id));

const describe = (role: OwnRole | undefined, t: Translate): string | null =>
  role
    ? [
        role.rights.map((right) => t(ACCESS_RIGHT_LABELS[right])).join(", ") ||
          t("keine Rechte"),
        role.description,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

export function roleChanges(
  before: RoleSetup,
  after: RoleSetup,
  t: Translate = asWritten
): NamedChange[] {
  const changes: NamedChange[] = [];
  for (const role of after.roles) {
    const old = before.roles.find(({ id }) => id === role.id);
    if (old && old.name !== role.name) {
      changes.push({ key: "Name", before: old.name, after: role.name });
    }
    const [was, is] = [describe(old, t), describe(role, t)];
    if (was !== is) changes.push({ key: role.name, before: was, after: is });
  }
  for (const role of removedRoles(before, after)) {
    changes.push({ key: role.name, before: describe(role, t), after: null });
  }
  return changes;
}
