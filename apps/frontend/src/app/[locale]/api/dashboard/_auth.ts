import { NextRequest } from "next/server";
import { getAuth, clerkClient } from "@clerk/nextjs/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import {
  AccessContext,
  canReadAllSubmitContent,
  deriveAccess,
  normalizeAccessRights,
  SubmitContentKind,
} from "@com.synergy/frontend-backend-dashboard/access";

/**
 * Central server-side authorization for all dashboard API routes.
 *
 * Clerk answers "who is logged in"; MongoDB answers "what may they do". On a
 * user's first authenticated request (or if the Clerk webhook never created
 * the Mongo user, e.g. in local dev) the user is upserted and their legacy
 * `privateMetadata.accessRights` are copied from Clerk exactly once. From then
 * on rights are managed in the dashboard (MongoDB only).
 */
export async function getCurrentUser(
  req: NextRequest
): Promise<AccessContext | null> {
  const { userId } = getAuth(req);
  if (!userId) return null;
  return getAccessContextForUserId(userId);
}

/** Same as `getCurrentUser`, for code that already has the Clerk user id. */
export async function getAccessContextForUserId(
  userId: string
): Promise<AccessContext> {
  await dbConnect();

  let dbUser = await User.findOne({ createdUserAuthId: userId }).lean<any>();

  if (!dbUser || !dbUser.accessRightsSyncedAt) {
    dbUser = await syncUserFromClerk(userId, dbUser);
  }

  // Membership grants access; `team.active` only controls bookability.
  const montageTeamExists = dbUser.montageTeamId
    ? !!(await Team.exists({ _id: dbUser.montageTeamId }))
    : false;

  return deriveAccess({
    userId,
    dbUserId: String(dbUser._id),
    accessRights: dbUser.accessRights,
    montageTeamId: dbUser.montageTeamId ? String(dbUser.montageTeamId) : null,
    montageTeamExists,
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
      { $set: { createdUserAuthId: userId } },
      { new: true, sort: { createdAt: -1 } }
    ).lean<any>();
    if (adopted) existing = adopted;
  }

  return User.findOneAndUpdate(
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
 * `canReadAllSubmitContent` for a Clerk user id (admins and "all:submits");
 * logged-out visitors never have it. Loads the user's rights from MongoDB, so
 * call it only after the cheaper public / member check failed.
 */
export async function userCanReadAllSubmitContent(
  userId: string | null | undefined,
  kind: SubmitContentKind
): Promise<boolean> {
  if (!userId) return false;
  return canReadAllSubmitContent(await getAccessContextForUserId(userId), kind);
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

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
