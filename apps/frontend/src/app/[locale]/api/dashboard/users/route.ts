import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { NextRequest, NextResponse } from "next/server";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const str = (value: unknown, max = 200) =>
  typeof value === "string" ? value.trim().slice(0, max) : undefined;

/**
 * Pre-create the Mongo user during the funnel sign-up (before the Clerk
 * account exists, so this stays unauthenticated). Only profile fields are
 * accepted: rights, team, Clerk link and verification state can never be set
 * here — those come from the admin UI and the verified sign-up (PUT /[id]).
 */
export async function POST(req: NextRequest) {
  await dbConnect();

  try {
    const body = await req.json().catch(() => ({}));
    // Stored as typed: the funnel looks users up by this exact value.
    const emailAddress = str(body?.emailAddress);
    if (!emailAddress || !EMAIL.test(emailAddress)) {
      return NextResponse.json(
        { success: false, error: "emailAddress required" },
        { status: 400 }
      );
    }

    const user = await User.create({
      status: "missing_requirements",
      emailAddress,
      firstName: str(body?.firstName) ?? null,
      lastName: str(body?.lastName) ?? null,
      phoneNumber: str(body?.phoneNumber, 50) ?? null,
    });
    return NextResponse.json(
      { success: true, data: { _id: user._id } },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }
}
