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

/**
 * Rights of the office (SYNERGIE staff): full admins, "Alle Anfragen lesen"
 * and "Projekte anlegen". Only they may look up other users by name or
 * e-mail (`canSearchUsers`).
 */
export const STAFF_RIGHTS = ["all:*", "all:submits", "submit:*"] as const;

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

/**
 * May search other users by name or e-mail (member picker): the office only.
 * Customers, Monteure and guests must not find other people's names and
 * e-mail addresses — they get a 403.
 */
export function canSearchUsers(
  ctx: Pick<AccessContext, "accessRights">
): boolean {
  return hasAnyRight(ctx.accessRights, STAFF_RIGHTS);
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

/**
 * Parts of a Submit that have their own visibility and members (steps, chats,
 * vaults), and what hangs below them (messages, assets).
 */
export type SubmitContentKind =
  | "steps"
  | "chats"
  | "vaults"
  | "messages"
  | "assets";

/**
 * May see *every* part of this kind in a Submit, including private parts the
 * user is not a member of: admins and "Alle Anfragen lesen" ("all:submits").
 * Everyone else who may read the Submit (`canReadSubmit`) only sees public
 * parts and parts they are a member of (`readableContentFilter`,
 * `isReadableContent`).
 *
 * The per-kind rights ("all:steps", "all:chats", "all:vaults",
 * "all:messages", "all:assets") are kept for old user documents. They cannot
 * be granted in the dashboard (not in KNOWN_ACCESS_RIGHTS), which is why
 * "all:submits" counts here too — otherwise users who see every inquiry in
 * the list got "Unauthorized" as soon as they opened one.
 */
export function canReadAllSubmitContent(
  ctx: AccessContext,
  kind: SubmitContentKind
): boolean {
  return hasAnyRight(ctx.accessRights, ["all:*", "all:submits", `all:${kind}`]);
}

/** One entry in the `members` list of a Submit, step, chat or vault. */
export interface MemberAccessShape {
  userAuthId?: string;
  userUid?: unknown;
  rights?: string[];
}

/** Visibility and members of a step, chat or vault. */
export interface ContentAccessShape {
  visibility?: string;
  members?: MemberAccessShape[];
}

/**
 * Who is asking, for member checks: the Clerk id and/or the Mongo user id.
 * Members are recognised by either (people invited before they had an
 * account are stored with their Mongo user id only). A plain string is a
 * Clerk id, as before.
 */
export type MemberIdentity =
  | string
  | { userId?: string | null; dbUserId?: string | null }
  | null
  | undefined;

function identityOf(who: MemberIdentity): {
  userId: string;
  dbUserId: string;
} {
  if (typeof who === "string") return { userId: who, dbUserId: "" };
  return { userId: who?.userId ?? "", dbUserId: who?.dbUserId ?? "" };
}

/**
 * Read check for one step, chat or vault for users without
 * `canReadAllSubmitContent`: public parts and parts the user is a member of
 * with read right — the same rule as `readableContentFilter`. Logged-out
 * visitors only get public parts (a member without ids never matches).
 */
export function isReadableContent(
  content: ContentAccessShape | null | undefined,
  who: MemberIdentity
): boolean {
  if (!content) return false;
  if (content.visibility === "public") return true;
  return memberRightsFor(content.members, identityOf(who)).includes("read");
}

/**
 * Mongo filter for the steps, chats or vaults of a readable Submit when
 * `canReadAllSubmitContent` is false: public parts plus parts the user is a
 * member of with read right, by Clerk id or by Mongo user id. Logged-out
 * visitors (public Submit) only get public parts — a member clause is never
 * built for a missing id, because `{ userAuthId: undefined }` would match
 * members that have no userAuthId.
 *
 * Members are stored in a free-form array, so a Mongo user id may be a
 * string or an ObjectId: pass `toObjectId` (the routes use mongoose's
 * `Types.ObjectId`) to match both.
 */
export function readableContentFilter(
  who: MemberIdentity,
  toObjectId?: (id: string) => unknown
): {
  $or: Record<string, unknown>[];
} {
  const { userId, dbUserId } = identityOf(who);
  const read = { $in: ["read"] };
  return {
    $or: [
      { visibility: "public" },
      ...(userId
        ? [{ members: { $elemMatch: { userAuthId: userId, rights: read } } }]
        : []),
      ...(dbUserId
        ? [
            {
              members: {
                $elemMatch: {
                  userUid: {
                    $in: toObjectId
                      ? [dbUserId, toObjectId(dbUserId)]
                      : [dbUserId],
                  },
                  rights: read,
                },
              },
            },
          ]
        : []),
    ],
  };
}

/**
 * Rights a member entry can carry on a Submit, step, chat or vault — the
 * options of "Mitglieder & Rechte" (Lesen, Schreiben, Rechte zuteilen).
 */
export const MEMBER_RIGHTS = ["read", "write", "assignRights"] as const;

/**
 * Old per-kind member rights on existing entries. They cannot be granted in
 * the dashboard anymore but keep working for the kind they name.
 */
export const LEGACY_MEMBER_WRITE_RIGHTS: Record<
  SubmitContentKind,
  readonly string[]
> = {
  steps: [],
  chats: ["write:chats"],
  messages: ["write:chats"],
  vaults: ["write:vaults"],
  assets: ["write:vaults"],
};

/**
 * Every right the user holds through a `members` list, matched by Clerk id
 * or by Mongo user id (like `canReadSubmit`). An entry without ids never
 * matches.
 */
export function memberRightsFor(
  members: MemberAccessShape[] | null | undefined,
  ctx: Pick<AccessContext, "userId" | "dbUserId">
): string[] {
  const rights = new Set<string>();
  for (const member of members ?? []) {
    const matches =
      (!!member.userAuthId && member.userAuthId === ctx.userId) ||
      (member.userUid != null &&
        !!ctx.dbUserId &&
        String(member.userUid) === ctx.dbUserId);
    if (!matches) continue;
    for (const right of member.rights ?? []) rights.add(right);
  }
  return Array.from(rights);
}

function grantsWrite(rights: string[], kind: SubmitContentKind): boolean {
  return (
    rights.includes("write") ||
    LEGACY_MEMBER_WRITE_RIGHTS[kind].some((right) => rights.includes(right))
  );
}

/**
 * May write every part of this kind in every Submit: full admins and the old
 * per-kind rights ("all:steps", "all:chats", "all:vaults", "all:messages",
 * "all:assets") on existing user documents. "Alle Anfragen lesen"
 * ("all:submits") is a read right and does not count.
 */
export function canWriteAllSubmitContent(
  ctx: AccessContext,
  kind: SubmitContentKind
): boolean {
  return hasAnyRight(ctx.accessRights, ["all:*", `all:${kind}`]);
}

/**
 * Is the user the customer who sent this Submit? Only verified e-mail
 * addresses count; pass a lazy getter (see `canReadSubmit`).
 */
export async function isSubmitOwner(
  submit: Pick<SubmitAccessShape, "emailAddress">,
  getEmailAddresses: () => Promise<string[]>
): Promise<boolean> {
  if (!submit.emailAddress) return false;
  const wanted = submit.emailAddress.toLowerCase();
  return (await getEmailAddresses()).some(
    (address) => address.toLowerCase() === wanted
  );
}

/**
 * May the user write in this Submit at all — create steps, chats and vaults,
 * post messages, upload files? Admins and the old per-kind rights, members of
 * the Submit with "write" (or the old "write:chats" / "write:vaults"), and
 * the customer who sent it. Public visibility alone is not enough: before,
 * every logged-in account could write into public Submits.
 */
export async function canWriteSubmit(
  ctx: AccessContext,
  submit: SubmitAccessShape,
  kind: SubmitContentKind,
  getEmailAddresses: () => Promise<string[]>
): Promise<boolean> {
  if (canWriteAllSubmitContent(ctx, kind)) return true;
  if (grantsWrite(memberRightsFor(submit.members, ctx), kind)) return true;
  return isSubmitOwner(submit, getEmailAddresses);
}

/**
 * May the user write into this step, chat or vault — post messages, upload
 * files, change title and text? Admins and the old per-kind rights always,
 * members of that part with "write" (someone handed them that right).
 * Public parts additionally for everyone who may write in the Submit
 * (`canWriteSubmit`, passed as a lazy getter so the e-mail lookup only runs
 * when it matters) — no longer for every logged-in account.
 */
export async function canWriteContent(
  ctx: AccessContext,
  content: ContentAccessShape | null | undefined,
  kind: SubmitContentKind,
  mayWriteSubmit: () => Promise<boolean>
): Promise<boolean> {
  if (canWriteAllSubmitContent(ctx, kind)) return true;
  if (!content) return false;
  if (grantsWrite(memberRightsFor(content.members, ctx), kind)) return true;
  return content.visibility === "public" && (await mayWriteSubmit());
}

/**
 * May change who sees a step, chat or vault (visibility, members) or delete
 * files of other users in it? Admins and the old per-kind rights, or members
 * of that part with "assignRights".
 */
export function canManageContentAccess(
  ctx: AccessContext,
  content: ContentAccessShape | null | undefined,
  kind: SubmitContentKind
): boolean {
  if (canWriteAllSubmitContent(ctx, kind)) return true;
  if (!content) return false;
  return memberRightsFor(content.members, ctx).includes("assignRights");
}

/** Which fields of a Submit a user may change (see `pickSubmitUpdate`). */
export interface SubmitUpdateRights {
  /** Full admin: every field, including the customer's e-mail address. */
  all: boolean;
  /** Status — "Anfrage-Status ändern" ("all:status"). */
  status: boolean;
  /** Public / private — "Projekte anlegen" ("submit:*"). */
  visibility: boolean;
  /**
   * Members and their rights — full admins and members with "assignRights"
   * (`canManageSubmitMembers`). The customer no longer: only the project's
   * admin hands out rights.
   */
  members: boolean;
  /** Answers and title — the customer, members with "write". */
  content: boolean;
}

/**
 * May change who takes part in this Submit and with which rights: full
 * admins, and members the admin gave "Rechte zuteilen" ("assignRights").
 * Being the customer who sent the Submit is not enough.
 */
export function canManageSubmitMembers(
  ctx: Pick<AccessContext, "userId" | "dbUserId" | "isAdmin">,
  submit: Pick<SubmitAccessShape, "members">
): boolean {
  if (ctx.isAdmin) return true;
  return memberRightsFor(submit.members, ctx).includes("assignRights");
}

/**
 * Rights the creator of a new step, chat or vault gets on it (for users who
 * do not write every part anyway). Only who may hand out rights in the
 * Submit also gets "assignRights"; everyone else may read and write what they
 * created, but not share it — that stays with the project's admin.
 */
export function creatorContentRights(
  ctx: Pick<AccessContext, "userId" | "dbUserId" | "isAdmin">,
  submit: Pick<SubmitAccessShape, "members">
): string[] {
  return canManageSubmitMembers(ctx, submit)
    ? ["read", "write", "assignRights"]
    : ["read", "write"];
}

export function getSubmitUpdateRights(
  ctx: AccessContext,
  submit: SubmitAccessShape,
  isOwner: boolean
): SubmitUpdateRights {
  const all = ctx.isAdmin;
  const rights = memberRightsFor(submit.members, ctx);
  return {
    all,
    status: all || hasAnyRight(ctx.accessRights, ["all:status"]),
    visibility: all || hasAnyRight(ctx.accessRights, ["submit:*"]),
    members: canManageSubmitMembers(ctx, submit),
    content: all || isOwner || rights.includes("write"),
  };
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
