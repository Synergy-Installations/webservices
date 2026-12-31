import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { funnelUserUpsert } from "@com.synergy/frontend-backend-dashboard/funnelUser";
import { NextRequest, NextResponse } from "next/server";
import { limitReached } from "../../../../../lib/publicForms/responses";
import { publicRoute } from "../_company";

/**
 * Pre-create the Mongo user during the funnel sign-up (before the Clerk
 * account exists, so this stays unauthenticated). Only profile fields are
 * accepted: rights, team, Clerk link and verification state can never be set
 * here. After the e-mail code the server links this document to the new
 * Clerk account by the verified address (see `syncUserFromClerk`).
 *
 * Anyone can call this, so it never reveals whether the address already has
 * a user: an existing one stays untouched, and the answer is the same either
 * way, without an id.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { locale: string } }
) {
  const body = await req.json().catch(() => ({}));
  const upsert = funnelUserUpsert(body);
  if (!upsert) {
    return NextResponse.json(
      { success: false, error: "emailAddress required" },
      { status: 400 }
    );
  }

  const limited = await limitReached("funnel-user", req, params.locale);
  if (limited) return limited;

  await dbConnect();
  try {
    await User.updateOne(upsert.filter, upsert.update, { upsert: true });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }
}

export const POST = publicRoute(handlePost);
