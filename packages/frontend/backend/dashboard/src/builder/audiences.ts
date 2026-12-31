/**
 * For whom something is set up: administrators, the office, the
 * Montageteams, customers, and the roles a company made itself (roles.ts).
 * Pure, also for the browser. It only decides what is shown and in which
 * order; what somebody may do is up to their rights.
 */
import { type AccessContext, hasAnyRight, STAFF_RIGHTS } from "../auth/access";
import { asWritten, type Translate } from "../language/translate";

export const BASE_ROLES = {
  admin: "Administratoren",
  office: "Büro",
  crew: "Montageteam",
  customer: "Kunden und Gäste",
} as const;
export type BaseRole = keyof typeof BASE_ROLES;

const OWN_ROLE = /^role:[a-z0-9-]{1,40}$/;

/** A base role, or „role:<id>“ for one of the company. */
export type AudienceKey = BaseRole | `role:${string}`;

export const isBaseRole = (value: unknown): value is BaseRole =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(BASE_ROLES, value);

export const isAudienceKey = (value: unknown): value is AudienceKey =>
  isBaseRole(value) || (typeof value === "string" && OWN_ROLE.test(value));

export const ownRoleKey = (roleId: string): AudienceKey => `role:${roleId}`;

export interface Audience {
  base: BaseRole;
  /** The role of the company this person has, if any. */
  own: AudienceKey | null;
}

/** What it takes to know somebody's audience. */
export type AudienceViewer = Pick<
  AccessContext,
  "accessRights" | "isAdmin" | "isMontageAdmin" | "montageTeamId" | "worksHere"
> & { roleId?: string | null };

/** The office: whoever has rights in the company beyond their own team. */
export const isOffice = (
  viewer: Pick<AccessContext, "accessRights" | "isMontageAdmin">
): boolean =>
  viewer.isMontageAdmin ||
  hasAnyRight(viewer.accessRights, [
    ...STAFF_RIGHTS,
    "offer:*",
    "offer:release",
  ]);

export const audienceOf = (viewer: AudienceViewer): Audience => ({
  base: viewer.isAdmin
    ? "admin"
    : isOffice(viewer)
      ? "office"
      : viewer.montageTeamId || viewer.worksHere
        ? "crew"
        : "customer",
  own: viewer.roleId ? ownRoleKey(viewer.roleId) : null,
});

/** Names for the pages; a role that is gone still has one. */
export const audienceName = (
  key: string,
  roles: readonly { id: string; name: string }[] = []
): string =>
  isBaseRole(key)
    ? BASE_ROLES[key]
    : (roles.find(({ id }) => ownRoleKey(id) === key)?.name ??
      "Gelöschte Rolle");

/** Everybody one can choose: the base roles, then those of the company. */
export const audienceChoices = (
  roles: readonly { id: string; name: string }[] = [],
  t: Translate = asWritten
): { key: AudienceKey; name: string }[] => [
  ...(Object.keys(BASE_ROLES) as BaseRole[]).map((key) => ({
    key,
    name: t(BASE_ROLES[key]),
  })),
  ...roles.map(({ id, name }) => ({ key: ownRoleKey(id), name })),
];

/**
 * Is something hidden from this person? Administrators always see it, or
 * nobody could bring it back. A role of the company counts for itself; the
 * base role only counts for people without one.
 */
export const isHiddenFor = (
  hiddenFor: readonly string[] | undefined,
  { base, own }: Audience
): boolean => base !== "admin" && !!hiddenFor?.includes(own ?? base);

/** Only what can be a role, each once; null if anything else is in there. */
export function parseAudiences(value: unknown): AudienceKey[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || !value.every(isAudienceKey)) return null;
  return Array.from(new Set(value));
}
