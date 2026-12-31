/**
 * Dashboard authorization — pure, framework-free logic.
 *
 * Clerk is the identity provider only (who is logged in). *What* a user may do
 * lives in MongoDB and counts in one company only: for the operator on the
 * `User` document, for other companies on `CompanyMember`
 * (platform/companyMembers.ts hides the difference). Both hold:
 *   - `accessRights`  — the existing string vocabulary ("all:*", "submit:*",
 *                       "montage:*", "offer:*", "all:submits", …)
 *   - `montageTeamId` — set once an admin approved the user as member of a
 *                       Montageteam (→ role "monteur")
 *
 * Route handlers resolve the current user via `getCurrentUser()` (apps/frontend
 * …/api/dashboard/_auth.ts) and then decide with the helpers below.
 */

import type { SupportGrant } from "../companies/supportRules";
import type { CompanySummary } from "../platform/companyRules";
import { isOperatorId } from "../platform/tenant";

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
  "offer:*",
  "offer:release",
] as const;
export type KnownAccessRight = (typeof KNOWN_ACCESS_RIGHTS)[number];

/** Names of the rights in the user management and the Änderungsprotokoll. */
export const ACCESS_RIGHT_LABELS: Record<KnownAccessRight, string> = {
  "all:*": "Administrator (alles)",
  "montage:*": "Montagekalender verwalten",
  "all:submits": "Alle Anfragen lesen",
  "all:status": "Anfrage-Status ändern",
  "submit:*": "Projekte anlegen",
  "offer:*": "Angebote und Preise",
  "offer:release": "Angebote, Rechnungen und Unterlagen freigeben",
};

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
  /**
   * Works on site without a team: employees of a company that has none, and
   * the people of a Subfirma in a project it took on. In a project they see
   * what a Monteur sees. Not at SYNERGIE, where a Monteur always has a team.
   */
  worksHere?: true;
  role: DashboardRole;
  /**
   * The role of the company this person has („Eigene Rollen“), for what is
   * shown to them. What they may do is in `accessRights`.
   */
  roleId?: string;
  isAdmin: boolean;
  isMontageAdmin: boolean;
  /**
   * The company all of the above counts in. Everywhere else the person is a
   * guest or customer.
   */
  company: CompanySummary;
  /**
   * Belongs to the operator and is working in its area. False for its
   * customers and guests. Not a right by itself: see `isOperatorAdmin`.
   */
  isOperator: boolean;
  /**
   * An admin of the operator whom this company let in for help: no member,
   * and only for as long as it says. The wrapper of the route stops what they
   * may not change (api/dashboard/_company.ts).
   */
  support?: SupportGrant;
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
  /** See `AccessContext.worksHere`; a team says it already. */
  worksHere?: boolean;
  roleId?: string | null;
  /** Rights and team are those of this company. */
  company: CompanySummary;
  /** Let in for help; the rights then come from that. */
  support?: SupportGrant | null;
}): AccessContext {
  const accessRights = normalizeAccessRights(input.accessRights);
  const isAdmin = hasAnyRight(accessRights, ADMIN_RIGHTS);
  const isMontageAdmin = hasAnyRight(accessRights, MONTAGE_ADMIN_RIGHTS);
  const montageTeamId =
    input.montageTeamId && input.montageTeamExists !== false
      ? String(input.montageTeamId)
      : null;

  const worksHere = !!input.worksHere && !montageTeamId;

  const role: DashboardRole = isMontageAdmin
    ? "admin"
    : montageTeamId || worksHere
      ? "monteur"
      : "customer";

  return {
    userId: input.userId,
    dbUserId: input.dbUserId,
    accessRights,
    montageTeamId,
    ...(worksHere ? { worksHere } : {}),
    role,
    ...(input.roleId ? { roleId: input.roleId } : {}),
    isAdmin,
    isMontageAdmin,
    company: input.company,
    isOperator:
      isOperatorId(input.company.id) &&
      (accessRights.length > 0 || montageTeamId !== null),
    ...(input.support
      ? { support: { level: input.support.level, until: input.support.until } }
      : {}),
  };
}

/**
 * May create companies and look after the platform: full admins of the
 * operator, while they are working there. It opens no data of other
 * companies.
 */
export const isOperatorAdmin = (
  ctx: Pick<AccessContext, "isAdmin" | "isOperator">
): boolean => ctx.isOperator && ctx.isAdmin;

/**
 * May search other users by name or e-mail (member picker): the office only.
 * Customers, Monteure and guests must not find other people's names and
 * e-mail addresses — they get a 403.
 */
export function canSearchUsers(
  ctx: Pick<AccessContext, "accessRights">
): boolean {
  return isOfficeStaff(ctx);
}

/** Rights that may create projects: full admins and "Projekte anlegen". */
export const PROJECT_CREATOR_RIGHTS = ["all:*", "submit:*"] as const;

/**
 * May create Anfragen in the dashboard and create the steps of an Anfrage
 * from a template (Vorlagen): full admins and "Projekte anlegen"
 * ("submit:*"). For an existing Anfrage the routes also check that the user
 * may write in it (canWriteSubmit).
 */
export function canCreateProjects(
  ctx: Pick<AccessContext, "accessRights">
): boolean {
  return hasAnyRight(ctx.accessRights, PROJECT_CREATOR_RIGHTS);
}

/**
 * May see purchase prices, markups, margins and offers that are not sent
 * yet: the office with "offer:*" or "offer:release". Never
 * customers, Monteure or guests — an answer to them must not even contain
 * these numbers.
 */
export function canSeePrices(
  ctx: Pick<AccessContext, "accessRights">
): boolean {
  return hasAnyRight(ctx.accessRights, ["all:*", "offer:*", "offer:release"]);
}

/** May write offers, prices, partners and articles. */
export function canManageOffers(
  ctx: Pick<AccessContext, "accessRights">
): boolean {
  return hasAnyRight(ctx.accessRights, ["all:*", "offer:*"]);
}

/**
 * May release an offer, document or invoice (platform/release.ts). A right of
 * its own: "Angebote und Preise" alone does not include it.
 */
export function canRelease(ctx: Pick<AccessContext, "accessRights">): boolean {
  return hasAnyRight(ctx.accessRights, ["all:*", "offer:release"]);
}

/**
 * „Kontakte“ gather what the Anfragen say about people, so only who may read
 * every Anfrage sees them.
 */
export function canSeeContacts(
  ctx: Pick<AccessContext, "accessRights">
): boolean {
  return hasAnyRight(ctx.accessRights, ["all:*", "all:submits"]);
}

/** May change, merge and import contacts; deleting is for admins. */
export function canManageContacts(
  ctx: Pick<AccessContext, "accessRights">
): boolean {
  return canSeeContacts(ctx) && canCreateProjects(ctx);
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
 * Read check for one step, chat or vault *inside an Anfrage the user may
 * read* (`canReadSubmit`), for users without `canReadAllSubmitContent`:
 * public parts and parts the user is a member of with read right — the same
 * rule as `readableContentFilter`. A member without ids never matches. To
 * open one part by its id, use `canReadContent`: it also checks the Anfrage.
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
 * May the user open this step, chat or vault by its id, or read its
 * messages ("messages") or files ("assets")? Admins and "all:submits"
 * (`canReadAllSubmitContent`) and members of the part with read right, as
 * before. A public part only for those who may read the Anfrage itself:
 * `mayReadSubmit` is a lazy `canReadSubmit`, so the e-mail lookup only runs
 * for public parts. Before, only the part's own visibility counted, and a
 * public part of a private Anfrage was open to everyone who knew its id.
 * Logged-out visitors (`ctx` null) read nothing, not even public parts.
 */
export async function canReadContent(
  ctx: AccessContext | null,
  content: ContentAccessShape | null | undefined,
  kind: SubmitContentKind,
  mayReadSubmit: () => Promise<boolean>
): Promise<boolean> {
  if (!ctx || !content) return false;
  if (canReadAllSubmitContent(ctx, kind)) return true;
  if (memberRightsFor(content.members, ctx).includes("read")) return true;
  if (content.visibility !== "public") return false;
  return mayReadSubmit();
}

/**
 * Mongo filter for the steps, chats or vaults of a readable Submit when
 * `canReadAllSubmitContent` is false: public parts plus parts the user is a
 * member of with read right, by Clerk id or by Mongo user id. Without an id
 * only public parts — a member clause is never built for a missing id,
 * because `{ userAuthId: undefined }` would match members that have no
 * userAuthId.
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
 * Rights a member entry can carry on a step, chat or vault:
 * - "read": Lesen — see it;
 * - "messages": Schreiben — post messages in its chat;
 * - "documents": Dokumente — upload files;
 * - "edit": Bearbeiten — title, description, status and order;
 * - "assignRights": Rechte zuteilen — visibility and members.
 * Nested: "edit" includes messages, documents and read; messages and
 * documents include read (`normalizeContentRights`). The Anfrage itself
 * keeps MEMBER_RIGHTS.
 */
export const CONTENT_MEMBER_RIGHTS = [
  "read",
  "messages",
  "documents",
  "edit",
  "assignRights",
] as const;
export type ContentMemberRight = (typeof CONTENT_MEMBER_RIGHTS)[number];

/** Names of the rights in the dashboard and in mails. */
export const CONTENT_RIGHT_LABELS: Record<ContentMemberRight, string> = {
  read: "Lesen",
  messages: "Schreiben",
  documents: "Dokumente",
  edit: "Bearbeiten",
  assignRights: "Rechte zuteilen",
};

const IMPLIED_CONTENT_RIGHTS: Partial<Record<string, readonly string[]>> = {
  edit: ["messages", "documents", "read"],
  messages: ["read"],
  documents: ["read"],
};

/**
 * Rights of a step, chat or vault member as they are stored: each right
 * with the rights it includes (see CONTENT_MEMBER_RIGHTS), in a fixed
 * order. Old rights ("write", "write:chats", "write:vaults") are kept as
 * they are; `contentCapabilities` reads them.
 */
export function normalizeContentRights(rights: readonly string[]): string[] {
  const all = new Set(rights);
  for (const right of rights) {
    for (const implied of IMPLIED_CONTENT_RIGHTS[right] ?? []) all.add(implied);
  }
  const ordered = CONTENT_MEMBER_RIGHTS.filter((right) => all.has(right));
  const rest = Array.from(all).filter(
    (right) => !(CONTENT_MEMBER_RIGHTS as readonly string[]).includes(right)
  );
  return [...ordered, ...rest];
}

/**
 * Rights after ticking (`on`) or unticking one right in the dashboard, with
 * the nesting: ticking includes what the right includes, unticking also
 * takes away the rights that include it (no "edit" without "messages").
 * Old "write" entries are turned into the new rights on the way.
 */
export function setContentRight(
  rights: readonly string[],
  right: ContentMemberRight,
  on: boolean,
  kind: SubmitContentKind
): string[] {
  const current = contentCapabilities(rights, kind);
  const next = new Set<string>(
    CONTENT_MEMBER_RIGHTS.filter((name) => current[name])
  );
  if (on) {
    next.add(right);
  } else {
    next.delete(right);
    for (const [wider, included] of Object.entries(IMPLIED_CONTENT_RIGHTS)) {
      if (included?.includes(right)) next.delete(wider);
    }
  }
  return normalizeContentRights(Array.from(next));
}

/** What a member may do in a step, chat or vault. */
export interface ContentCapabilities {
  read: boolean;
  messages: boolean;
  documents: boolean;
  edit: boolean;
  assignRights: boolean;
}

/**
 * What these member rights allow in a step, chat or vault. Old entries:
 * "write" (and "write:chats" / "write:vaults" for their kind) counts as
 * messages and documents, but not as edit — no data migration needed.
 * Reading still needs "read" itself, as before.
 */
export function contentCapabilities(
  rights: readonly string[],
  kind: SubmitContentKind
): ContentCapabilities {
  const has = (right: string) => rights.includes(right);
  const oldWrite =
    has("write") ||
    LEGACY_MEMBER_WRITE_RIGHTS[kind].some((right) => has(right));
  const edit = has("edit");
  return {
    read: has("read"),
    messages: edit || oldWrite || has("messages"),
    documents: edit || oldWrite || has("documents"),
    edit,
    assignRights: has("assignRights"),
  };
}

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

/**
 * May write every part of this kind in every Submit: full admins and the old
 * per-kind rights ("all:steps", "all:chats", "all:vaults", "all:messages",
 * "all:assets") on existing user documents. "Alle Anfragen lesen"
 * ("all:submits") is a read right and does not count.
 */
export function canWriteAllSubmitContent(
  ctx: Pick<AccessContext, "accessRights">,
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
 * The rule of `canWriteSubmit` without the lookup of the addresses: the pages
 * know already whether the user is the customer.
 */
export function mayWriteInSubmit(
  ctx: Pick<AccessContext, "userId" | "dbUserId" | "accessRights">,
  submit: Pick<SubmitAccessShape, "members">,
  kind: SubmitContentKind,
  /** The customer who sent the Submit (isSubmitOwner). */
  isCustomer: boolean
): boolean {
  if (isCustomer || canWriteAllSubmitContent(ctx, kind)) return true;
  const rights = memberRightsFor(submit.members, ctx);
  return (
    rights.includes("write") ||
    LEGACY_MEMBER_WRITE_RIGHTS[kind].some((right) => rights.includes(right))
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
  return (
    mayWriteInSubmit(ctx, submit, kind, false) ||
    isSubmitOwner(submit, getEmailAddresses)
  );
}

/**
 * May add steps to this Submit: admins (and the old "all:steps"), members
 * with "Schreiben", and "Projekte anlegen" who may write in it. Not the
 * customer who sent it, also not as a member (every customer is one): the
 * steps are planned by the office. The customer still starts chats and
 * vaults of their own (canWriteSubmit).
 */
export function canCreateSteps(
  ctx: Pick<AccessContext, "userId" | "dbUserId" | "accessRights">,
  submit: Pick<SubmitAccessShape, "members">,
  /** The customer who sent the Submit (isSubmitOwner). */
  isCustomer: boolean
): boolean {
  if (canWriteAllSubmitContent(ctx, "steps")) return true;
  const mayWrite = memberRightsFor(submit.members, ctx).includes("write");
  return canCreateProjects(ctx)
    ? mayWrite || isCustomer
    : mayWrite && !isCustomer;
}

/** What a user does in a step, chat or vault (see contentCapabilities). */
export type ContentAction = "messages" | "documents" | "edit";

/**
 * What the user may do in this step, chat or vault, for the UI and the
 * routes. Admins and the old per-kind rights may do everything. Members do
 * what their rights allow. Public parts: everyone who may write in the
 * Anfrage (`mayWriteSubmit`, see canWriteSubmit) also posts messages and
 * uploads files there, but never edits — title, description, status and
 * order change only with "edit".
 */
export function contentCapabilitiesFor(
  ctx: Pick<AccessContext, "userId" | "dbUserId" | "accessRights">,
  content: ContentAccessShape | null | undefined,
  kind: SubmitContentKind,
  mayWriteSubmit: boolean
): ContentCapabilities {
  if (canWriteAllSubmitContent(ctx, kind)) {
    return {
      read: true,
      messages: true,
      documents: true,
      edit: true,
      assignRights: true,
    };
  }
  const own = contentCapabilities(memberRightsFor(content?.members, ctx), kind);
  const publicWriter =
    !!content && content.visibility === "public" && mayWriteSubmit;
  return {
    ...own,
    read: own.read || (!!content && content.visibility === "public"),
    messages: own.messages || publicWriter,
    documents: own.documents || publicWriter,
  };
}

/**
 * Server check for one action in a step, chat or vault — post messages
 * ("messages"), upload files ("documents"), change title, description,
 * status and order ("edit"). Same rules as contentCapabilitiesFor;
 * `mayWriteSubmit` is a lazy getter, so the e-mail lookup only runs for
 * public parts.
 */
export async function canDoInContent(
  ctx: AccessContext,
  content: ContentAccessShape | null | undefined,
  action: ContentAction,
  kind: SubmitContentKind,
  mayWriteSubmit: () => Promise<boolean>
): Promise<boolean> {
  if (!content && !canWriteAllSubmitContent(ctx, kind)) return false;
  if (contentCapabilitiesFor(ctx, content, kind, false)[action]) return true;
  if (action === "edit" || content?.visibility !== "public") return false;
  return mayWriteSubmit();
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

/** Belongs to the SYNERGIE office (`STAFF_RIGHTS`). */
export function isOfficeStaff(
  ctx: Pick<AccessContext, "accessRights">
): boolean {
  return hasAnyRight(ctx.accessRights, STAFF_RIGHTS);
}

/**
 * May see and tick the tasks of a step, its date and who is responsible: the
 * office, and people who take part in the step themselves. Never the
 * customer, and nobody only because the step is visible to the whole
 * project. For a step the user may read (`canReadContent`).
 */
export function canSeeStepTasks(
  ctx: Pick<AccessContext, "userId" | "dbUserId" | "accessRights">,
  step: Pick<ContentAccessShape, "members"> | null | undefined,
  isCustomer: boolean
): boolean {
  if (isOfficeStaff(ctx)) return true;
  if (isCustomer || !step) return false;
  return memberRightsFor(step.members, ctx).includes("read");
}

/**
 * May write, move and delete the tasks of a step and set its date and who is
 * responsible: who sees them and may edit the step ("Bearbeiten").
 */
export function canEditStepTasks(
  ctx: Pick<AccessContext, "userId" | "dbUserId" | "accessRights">,
  step: ContentAccessShape | null | undefined,
  isCustomer: boolean
): boolean {
  return (
    canSeeStepTasks(ctx, step, isCustomer) &&
    contentCapabilitiesFor(ctx, step, "steps", false).edit
  );
}

/**
 * May be responsible for a step: the office and who takes part in it, but
 * not the customer.
 */
export function mayBeAssignee(
  person: { id: string; accessRights?: unknown },
  step: Pick<ContentAccessShape, "members"> | null | undefined,
  customerId: string | null
): boolean {
  if (hasAnyRight(person.accessRights, STAFF_RIGHTS)) return true;
  if (person.id === customerId) return false;
  return memberRightsFor(step?.members, {
    userId: "",
    dbUserId: person.id,
  }).includes("read");
}

/**
 * On whose side somebody looks at an Anfrage they may read: the office, the
 * customer who sent it, a Monteur (of a team, or see `worksHere`), or
 * somebody else who was let in („guest“). Material, papers and extra work are for the office and the crew;
 * the same people the switches of these functions are known to
 * (platform/features.ts).
 */
export type OrderRole = "office" | "crew" | "customer" | "guest";

export function orderRole(
  ctx: Pick<
    AccessContext,
    "accessRights" | "isMontageAdmin" | "montageTeamId" | "worksHere"
  >,
  isCustomer: boolean
): OrderRole {
  if (ctx.isMontageAdmin || isOfficeStaff(ctx)) return "office";
  if (isCustomer) return "customer";
  return ctx.montageTeamId || ctx.worksHere ? "crew" : "guest";
}

/**
 * May write the material list and the papers of an Anfrage, check extra work
 * and put the closing folder together: full admins, and people of the office
 * who may write in this Anfrage ("Personen") — the same people who write its
 * steps. Not the crew, not the customer.
 */
export function canManageOrder(
  ctx: Pick<
    AccessContext,
    | "userId"
    | "dbUserId"
    | "accessRights"
    | "isAdmin"
    | "isMontageAdmin"
    | "montageTeamId"
  >,
  submit: Pick<SubmitAccessShape, "members">
): boolean {
  if (ctx.isAdmin) return true;
  return (
    orderRole(ctx, false) === "office" &&
    memberRightsFor(submit.members, ctx).includes("write")
  );
}

/** Which fields of a Submit a user may change (see `pickSubmitUpdate`). */
export interface SubmitUpdateRights {
  /** Full admin: every field, including the customer's e-mail address. */
  all: boolean;
  /**
   * Status, i.e. which step is the current one — "Anfrage-Status ändern"
   * ("all:status"). The old free-text status is no longer written.
   */
  status: boolean;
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
 * May change what the office typed in „Neue Anfrage“ (name, phone, address,
 * services, note): who runs the Anfrage. Never the customer, also not one who
 * was given "Rechte zuteilen". The e-mail address is for admins only: it
 * decides who the customer is.
 */
export function canEditManualEntry(
  ctx: Pick<AccessContext, "userId" | "dbUserId" | "isAdmin">,
  submit: Pick<SubmitAccessShape, "members">,
  /** The customer who sent the Submit (isSubmitOwner). */
  isCustomer: boolean
): boolean {
  return ctx.isAdmin || (!isCustomer && canManageSubmitMembers(ctx, submit));
}

/**
 * Rights the creator of a new step, chat or vault gets on it. The creator
 * takes part in it (and gets the mails of its chat) and may edit it. Only who
 * may hand out rights in the Submit also gets "assignRights"; everyone else
 * may not share it — that stays with the project's admin.
 */
export function creatorContentRights(
  ctx: Pick<AccessContext, "userId" | "dbUserId" | "isAdmin">,
  submit: Pick<SubmitAccessShape, "members">
): string[] {
  const rights = ["read", "messages", "documents", "edit"];
  return canManageSubmitMembers(ctx, submit)
    ? [...rights, "assignRights"]
    : rights;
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
    members: canManageSubmitMembers(ctx, submit),
    content: all || isOwner || rights.includes("write"),
  };
}

/** Minimal Submit shape needed for read checks. */
export interface SubmitAccessShape {
  /** Stored on old Anfragen; grants nothing (see canReadSubmit). */
  visibility?: string;
  emailAddress?: string;
  members?: { userAuthId?: string; userUid?: unknown; rights?: string[] }[];
}

/**
 * May the user read this Submit (and therefore see its Montagetermin)?
 * Admins / "all:submits" / Montage-admins, members with read rights, and the
 * customer whose e-mail address the Submit was sent from. An Anfrage is
 * never public: a stored `visibility: "public"` opens it to nobody else.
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
 * e-mail) and who manages the project ("Rechte zuteilen"). "Schreiben" is not
 * enough: everyone invited gets it, also a Subfirma, and the date is planned
 * by the project's admin or chosen by the customer.
 * Whether an *existing* booking may be changed is decided by the caller
 * (customers may only move bookings that were made by a customer).
 */
export async function canBookSubmit(
  ctx: AccessContext,
  submit: SubmitAccessShape,
  getEmailAddresses: () => Promise<string[]>
): Promise<boolean> {
  if (ctx.isMontageAdmin) return true;
  if (memberRightsFor(submit.members, ctx).includes("assignRights")) {
    return true;
  }
  return isSubmitOwner(submit, getEmailAddresses);
}
