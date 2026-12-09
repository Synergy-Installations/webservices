/**
 * Dashboard authorization — pure, framework-free logic.
 *
 * Clerk is the identity provider only (who is logged in). *What* a user may do
 * lives in MongoDB on the `User` document:
 *   - `accessRights`  — the existing string vocabulary ("all:*", "submit:*",
 *                       "montage:*", "all:submits", "all:status", …)
 *   - `montageTeamId` — set once an admin approved the user as member of a
 *                       Montageteam (→ role "monteur")
 *
 * Route handlers resolve the current user via `getCurrentUser()` (apps/frontend
 * …/api/dashboard/_auth.ts) and then decide with the helpers below.
 */

export type DashboardRole = "admin" | "monteur" | "customer";

/** Rights that make a user a full admin. */
export const ADMIN_RIGHTS = ["all:*"];
/** Rights that grant full control over the Montagekalender. */
export const MONTAGE_ADMIN_RIGHTS = ["all:*", "montage:*"];

/** Every right an admin may hand out in the dashboard user management. */
export const KNOWN_ACCESS_RIGHTS = [
  "all:*",
  "all:submits",
  "all:status",
  "submit:*",
  "montage:*",
] as const;

export interface AccessContext {
  /** Clerk user id. */
  userId: string;
  /** Mongo `User._id` (string). */
  dbUserId: string;
  accessRights: string[];
  /**
   * Team the user belongs to as Monteur. Access does not depend on the team
   * being `active` — that flag only controls whether the team gets bookings.
   */
  montageTeamId: string | null;
  role: DashboardRole;
  isAdmin: boolean;
  isMontageAdmin: boolean;
}

/** A right looks like "scope:action", e.g. "all:*" or "montage:*". */
const RIGHT_PATTERN = /^[a-z]+:[a-z*]+$/i;

/**
 * Tolerant reader for stored rights. Accepts the canonical array, but also
 * what people type by hand in Atlas / Clerk: a plain string ("all:*") or a
 * comma/space separated list. Anything that does not look like a right is
 * dropped — this also discards garbage like ["a","l","l",":","*"].
 */
export function normalizeAccessRights(value: unknown): string[] {
  const raw: unknown[] = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[\s,]+/)
      : [];
  const rights = raw
    .filter((r): r is string => typeof r === "string")
    .map((r) => r.trim())
    .filter((r) => RIGHT_PATTERN.test(r));
  return Array.from(new Set(rights));
}

export function hasAnyRight(
  accessRights: unknown,
  wanted: readonly string[]
): boolean {
  return normalizeAccessRights(accessRights).some((right) =>
    wanted.includes(right)
  );
}

export function deriveAccess(input: {
  userId: string;
  dbUserId: string;
  /** Stored value — normalized here, so strings work too. */
  accessRights?: unknown;
  montageTeamId?: string | null;
  /** Whether the referenced team still exists. */
  montageTeamExists?: boolean;
}): AccessContext {
  const accessRights = normalizeAccessRights(input.accessRights);
  const isAdmin = hasAnyRight(accessRights, ADMIN_RIGHTS);
  const isMontageAdmin = hasAnyRight(accessRights, MONTAGE_ADMIN_RIGHTS);
  const montageTeamId =
    input.montageTeamId && input.montageTeamExists !== false
      ? String(input.montageTeamId)
      : null;

  const role: DashboardRole = isMontageAdmin
    ? "admin"
    : montageTeamId
      ? "monteur"
      : "customer";

  return {
    userId: input.userId,
    dbUserId: input.dbUserId,
    accessRights,
    montageTeamId,
    role,
    isAdmin,
    isMontageAdmin,
  };
}

/** May see /dashboard/montagekalender at all (admin or Monteur). */
export function canViewMontageCalendar(ctx: AccessContext): boolean {
  return ctx.isMontageAdmin || ctx.montageTeamId !== null;
}

/** May create / delete blocks for `teamId`. Monteure only for their own team. */
export function canManageTeamBlocks(
  ctx: AccessContext,
  teamId: string
): boolean {
  if (ctx.isMontageAdmin) return true;
  return ctx.montageTeamId !== null && ctx.montageTeamId === String(teamId);
}

/** Minimal Submit shape needed for read checks. */
export interface SubmitAccessShape {
  visibility?: string;
  emailAddress?: string;
  members?: { userAuthId?: string; userUid?: unknown; rights?: string[] }[];
}

/**
 * May the user read this Submit (and therefore see its Montagetermin)?
 * Admins / "all:submits" / Montage-admins, public submits, members with read
 * rights, and the customer whose e-mail address the Submit was sent from.
 * `emailAddresses` is only consulted as a last resort (pass a lazy getter so
 * the Clerk lookup is skipped for admins and members).
 */
export async function canReadSubmit(
  ctx: AccessContext,
  submit: SubmitAccessShape,
  getEmailAddresses: () => Promise<string[]>
): Promise<boolean> {
  if (ctx.isMontageAdmin) return true;
  if (hasAnyRight(ctx.accessRights, ["all:*", "all:submits"])) return true;
  if (submit.visibility === "public") return true;

  const isMember = (submit.members ?? []).some(
    (m) =>
      (m.userAuthId === ctx.userId ||
        (m.userUid != null && String(m.userUid) === ctx.dbUserId)) &&
      (m.rights ?? []).includes("read")
  );
  if (isMember) return true;

  if (submit.emailAddress) {
    const emails = (await getEmailAddresses()).map((e) => e.toLowerCase());
    if (emails.includes(submit.emailAddress.toLowerCase())) return true;
  }
  return false;
}

/**
 * May the user book / re-book the Montagetermin of this Submit themselves?
 * Montage-admins always; otherwise the customer who sent the Submit (verified
 * e-mail) or a member with write rights. Public visibility alone is not enough.
 * Whether an *existing* booking may be changed is decided by the caller
 * (customers may only move bookings that were made by a customer).
 */
export async function canBookSubmit(
  ctx: AccessContext,
  submit: SubmitAccessShape,
  getEmailAddresses: () => Promise<string[]>
): Promise<boolean> {
  if (ctx.isMontageAdmin) return true;

  const isWriter = (submit.members ?? []).some(
    (m) =>
      (m.userAuthId === ctx.userId ||
        (m.userUid != null && String(m.userUid) === ctx.dbUserId)) &&
      (m.rights ?? []).includes("write")
  );
  if (isWriter) return true;

  if (submit.emailAddress) {
    const emails = (await getEmailAddresses()).map((e) => e.toLowerCase());
    if (emails.includes(submit.emailAddress.toLowerCase())) return true;
  }
  return false;
}
