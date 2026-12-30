import { NextRequest, NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import { getAuth } from "@clerk/nextjs/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { canSearchUsers } from "@com.synergy/frontend-backend-dashboard/access";
import { getAccessContextForUserId, getClerkEmailAddresses } from "../../_auth";

/** Fields any logged-in user may see about another user (member lists). */
const PUBLIC_FIELDS = { firstName: 1, lastName: 1, emailAddress: 1 } as const;

/**
 * Look up users by Mongo id (default), `?query=emailAddress` or
 * `?query=authId`. Requires a login and only returns name + e-mail — never
 * rights, team, phone or verification state.
 *
 * Looking someone up by e-mail address or Clerk id is a search: only the
 * office may do it (`canSearchUsers`), everyone else only for their own
 * Clerk id. The member lists resolve their members by Mongo id.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { userId } = getAuth(req);
  if (!userId) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }
  const { id } = params;
  const query = new URL(req.url).searchParams.get("query");

  await dbConnect();
  try {
    const isSearch = query === "emailAddress" || query === "authId";
    const isOwnAccount = query === "authId" && id === userId;
    if (
      isSearch &&
      !isOwnAccount &&
      !canSearchUsers(await getAccessContextForUserId(userId))
    ) {
      return NextResponse.json(
        { success: false, error: "Forbidden" },
        { status: 403 }
      );
    }

    let filter: Record<string, unknown>;
    if (query === "emailAddress") filter = { emailAddress: id };
    else if (query === "authId") filter = { createdUserAuthId: id };
    else if (isValidObjectId(id)) filter = { _id: id };
    else return NextResponse.json({ success: true, data: [] });

    const items = await User.find(filter)
      .select(PUBLIC_FIELDS)
      .limit(20)
      .lean();
    return NextResponse.json({ success: true, data: items });
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }
}

/**
 * Update a user's profile. Rights and Montageteam are NOT editable here (see
 * /api/dashboard/admin/users/[id]) — previously this unauthenticated route
 * accepted any body, which would have let anyone grant themselves "all:*".
 *
 * Allowed:
 *  - admins: name / phone / status of any user
 *  - the funnel right after sign-up: linking the pre-created user document to
 *    the caller's own Clerk account, if its e-mail is one of the caller's
 *    verified addresses and it is not linked to someone else yet
 */
export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { userId } = getAuth(req);
  if (!userId) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }
  const { id } = params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ success: false }, { status: 404 });
  }

  await dbConnect();

  try {
    const body = await req.json().catch(() => ({}));
    const target = await User.findById(id)
      .select({ emailAddress: 1, createdUserAuthId: 1 })
      .lean<any>();
    if (!target) {
      return NextResponse.json({ success: false }, { status: 404 });
    }

    const update: Record<string, unknown> = {};
    for (const key of ["firstName", "lastName", "phoneNumber"] as const) {
      if (typeof body?.[key] === "string")
        update[key] = body[key].slice(0, 200);
    }
    if (body?.status === "complete" || body?.status === "incomplete") {
      update.status = body.status;
    }

    const ctx = await getAccessContextForUserId(userId);
    if (!ctx.isAdmin) {
      const linkedToOther =
        target.createdUserAuthId && target.createdUserAuthId !== userId;
      const ownEmails = (await getClerkEmailAddresses(userId)).map((e) =>
        e.toLowerCase()
      );
      const isOwnEmail = ownEmails.includes(
        String(target.emailAddress ?? "").toLowerCase()
      );
      if (linkedToOther || !isOwnEmail) {
        return NextResponse.json(
          { success: false, error: "Forbidden" },
          { status: 403 }
        );
      }
      // The caller proved ownership of the (verified) e-mail address.
      if (body?.createdUserAuthId !== undefined) {
        if (body.createdUserAuthId !== userId) {
          return NextResponse.json(
            { success: false, error: "Forbidden" },
            { status: 403 }
          );
        }
        update.createdUserAuthId = userId;
      }
      if (body?.verifications?.emailAddress === true) {
        update["verifications.emailAddress"] = true;
      }
    }

    if (Object.keys(update).length === 0) {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    const user = await User.findByIdAndUpdate(
      id,
      { $set: update },
      { new: true, runValidators: true }
    )
      .select({ ...PUBLIC_FIELDS, status: 1, createdUserAuthId: 1 })
      .lean();
    return NextResponse.json({ success: true, data: user }, { status: 200 });
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }
}
