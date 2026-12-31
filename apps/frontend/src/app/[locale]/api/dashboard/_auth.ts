import { NextRequest } from "next/server";
import { getAuth, clerkClient } from "@clerk/nextjs/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import {
  AccessContext,
  ADMIN_RIGHTS,
  canReadContent,
  canReadSubmit,
  ContentAccessShape,
  deriveAccess,
  normalizeAccessRights,
  readableContentFilter,
  SubmitAccessShape,
  SubmitContentKind,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  currentLanguage,
  say,
} from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { runningSupport } from "@com.synergy/frontend-backend-dashboard/companies/supportStore";
import { findCompany } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import {
  isAdminOfOperator,
  membershipHere,
} from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { isOperatorId } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { linkMemberEntries, toObjectId } from "./_memberAccounts";

/**
 * Central server-side authorization for all dashboard API routes.
 *
 * Clerk answers "who is logged in"; MongoDB answers "what may they do". On a
 * user's first authenticated request (or if the Clerk webhook never created
 * the Mongo user, e.g. in local dev) the user is upserted and their legacy
 * `privateMetadata.accessRights` are copied from Clerk exactly once. From then
 * on rights are managed in the dashboard (MongoDB only).
 *
 * All rights are those in the company of the frame, which the wrapper of the
 * route sets (_company.ts): an admin of one company is a guest in another.
 */
export async function getCurrentUser(
  req: NextRequest
): Promise<AccessContext | null> {
  const { userId } = getAuth(req);
  if (!userId) return null;
  return getAccessContextForUserId(userId);
}

/**
 * The Mongo user of a Clerk account, created if it is missing. The only
 * lookup that works without a company; it says nothing about rights.
 */
export async function loadDbUser(userId: string): Promise<any> {
  await dbConnect();
  const dbUser = await User.findOne({
    createdUserAuthId: userId,
  }).lean<any>();
  return dbUser?.accessRightsSyncedAt
    ? dbUser
    : syncUserFromClerk(userId, dbUser);
}

/** Same as `getCurrentUser`, for code that already has the Clerk user id. */
export async function getAccessContextForUserId(
  userId: string
): Promise<AccessContext> {
  // First, so that a missing company shows before anything is read.
  const companyId = currentCompanyId();
  const dbUser = await loadDbUser(userId);
  const [company, member] = await Promise.all([
    findCompany(companyId),
    membershipHere(dbUser),
  ]);
  if (!company) throw new Error(`No such company: ${companyId}`);
  // Let in for help: sees what an admin of the company sees.
  const support =
    !member && isAdminOfOperator(dbUser) ? await runningSupport() : null;

  // Membership grants access; `team.active` only controls bookability.
  const montageTeamId = member?.montageTeamId ?? null;
  const montageTeamExists = montageTeamId
    ? !!(await Team.exists({ _id: montageTeamId }))
    : false;

  return deriveAccess({
    userId,
    dbUserId: String(dbUser._id),
    accessRights: member?.accessRights ?? (support ? ADMIN_RIGHTS : []),
    montageTeamId,
    montageTeamExists,
    // Small companies have no teams: whoever belongs to one works there.
    worksHere: !!member && !isOperatorId(companyId),
    roleId: member?.roleId,
    company,
    support,
  });
}

async function syncUserFromClerk(userId: string, existingDoc: any | null) {
  let existing = existingDoc;
  const client = await clerkClient();
  const clerkUser = await client.users.getUser(userId);

  // Legacy rights lived in Clerk — server checks read privateMetadata, the UI
  // read publicMetadata. Take both (publicMetadata is only writable from the
  // Clerk backend/dashboard, never by the user, so it is safe to trust).
  const mergedRights = normalizeAccessRights([
    ...normalizeAccessRights(existing?.accessRights),
    ...normalizeAccessRights(clerkUser.privateMetadata?.accessRights),
    ...normalizeAccessRights(clerkUser.publicMetadata?.accessRights),
  ]);

  const primaryEmail =
    clerkUser.emailAddresses.find(
      (e) => e.id === clerkUser.primaryEmailAddressId
    ) ?? clerkUser.emailAddresses[0];
  const emailVerified = primaryEmail?.verification?.status === "verified";

  // No document for this Clerk account yet → adopt the one the funnel
  // pre-created for the same *verified* e-mail address instead of creating a
  // duplicate user.
  if (!existing && emailVerified && primaryEmail?.emailAddress) {
    const escaped = primaryEmail.emailAddress.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );
    const adopted = await User.findOneAndUpdate(
      {
        emailAddress: { $regex: `^${escaped}$`, $options: "i" },
        $or: [
          { createdUserAuthId: null },
          { createdUserAuthId: { $exists: false } },
        ],
      },
      {
        // The address is verified, so the funnel's document is too (the
        // funnel no longer sends this from the browser after the e-mail code).
        $set: {
          createdUserAuthId: userId,
          status: "complete",
          "verifications.emailAddress": true,
        },
      },
      { new: true, sort: { createdAt: -1 } }
    ).lean<any>();
    if (adopted) existing = adopted;
  }

  const saved = await User.findOneAndUpdate(
    { createdUserAuthId: userId },
    {
      $set: {
        accessRights: mergedRights,
        accessRightsSyncedAt: new Date(),
      },
      $setOnInsert: {
        status: emailVerified ? "complete" : "incomplete",
        firstName: clerkUser.firstName,
        lastName: clerkUser.lastName,
        emailAddress: primaryEmail?.emailAddress ?? "",
        phoneNumber: clerkUser.phoneNumbers[0]?.phoneNumber ?? null,
        verifications: { emailAddress: emailVerified, phoneNumber: false },
        createdAt: new Date(),
        montageTeamId: null,
      },
    },
    { upsert: true, new: true }
  ).lean<any>();
  // Memberships stored with the Mongo user id (invitations) get the Clerk id
  // too, also those of another user that was made for the same address, e.g.
  // by an invitation after the account was there.
  if (emailVerified && primaryEmail?.emailAddress) {
    await linkMemberEntries(
      String(saved._id),
      userId,
      primaryEmail.emailAddress
    );
  }
  return saved;
}

/**
 * The Clerk user's *verified* e-mail addresses (for Submit ownership checks —
 * unverified addresses must never grant access to someone else's Submit).
 */
export async function getClerkEmailAddresses(
  userId: string
): Promise<string[]> {
  const client = await clerkClient();
  const clerkUser = await client.users.getUser(userId);
  return clerkUser.emailAddresses
    .filter((e) => e.verification?.status === "verified")
    .map((e) => e.emailAddress);
}

/**
 * Clerk id and Mongo user id of a logged-in user, for member checks
 * (members invited before they had an account are stored with their Mongo
 * user id). Null for logged-out visitors.
 */
export async function getMemberIdentity(
  userId: string | null | undefined
): Promise<{ userId: string; dbUserId: string } | null> {
  if (!userId) return null;
  // Same lookup as every other check: right after signing up through an
  // invitation, this takes the pre-created user over if the Clerk webhook
  // has not done it yet.
  const ctx = await getAccessContextForUserId(userId);
  return { userId, dbUserId: ctx.dbUserId };
}

/**
 * `canReadContent` for a logged-in Clerk user: may they open this step, chat
 * or vault of `submit` (the Anfrage of the URL), or read its messages or
 * files? Admins, "all:submits" and members of the part as before; a public
 * part only if they may read the Anfrage (`canReadSubmit` — the e-mail lookup
 * for the customer runs only then).
 */
export async function userCanReadContent(
  userId: string,
  submit: SubmitAccessShape,
  content: ContentAccessShape,
  kind: SubmitContentKind
): Promise<boolean> {
  const ctx = await getAccessContextForUserId(userId);
  return canReadContent(ctx, content, kind, () =>
    canReadSubmit(ctx, submit, () => getClerkEmailAddresses(userId))
  );
}

/** `readableContentFilter` for a Clerk user id (member by either id). */
export async function readableContentFilterFor(
  userId: string | null | undefined
): Promise<{ $or: Record<string, unknown>[] }> {
  return readableContentFilter(await getMemberIdentity(userId), toObjectId);
}

/**
 * Resolve the current user or return a ready-made 401. Use as:
 *   const gate = await requireUser(req); if ("error" in gate) return gate.error;
 */
export async function requireUser(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const ctx = await getCurrentUser(req);
  if (!ctx)
    return { error: json({ success: false, error: "Unauthorized" }, 401) };
  return { ctx };
}

/** Like `requireUser`, but additionally demands a full admin ("all:*"). */
export async function requireAdmin(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  if (!gate.ctx.isAdmin) {
    return { error: json({ success: false, error: "Forbidden" }, 403) };
  }
  return gate;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/**
 * What the server says itself (`error`, `message` and the messages below
 * `fields`) in the language of the request. Names in the data are
 * translated by the page that shows them.
 */
function inItsLanguage(body: unknown): unknown {
  if (currentLanguage() === "de" || !isRecord(body)) return body;
  const inWords = (value: unknown) =>
    typeof value === "string" ? say(value) : value;
  const answer = { ...body };
  for (const key of ["error", "message"]) {
    if (key in answer) answer[key] = inWords(answer[key]);
  }
  if (isRecord(answer.fields)) {
    answer.fields = Object.fromEntries(
      Object.entries(answer.fields).map(([key, text]) => [key, inWords(text)])
    );
  }
  return answer;
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(inItsLanguage(body)), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
