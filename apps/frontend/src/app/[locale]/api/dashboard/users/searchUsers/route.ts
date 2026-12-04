import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { NextRequest } from "next/server";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { getAuth } from "@clerk/nextjs/server"; // Ensure you have this package installed
import User from "@com.synergy/frontend-backend-dashboard/user";

export async function GET(req: NextRequest) {
  const { userId } = getAuth(req); // Get the authenticated user's ID from the session

  const { searchParams } = new URL(req.url);
  const searchValue = searchParams.get("searchValue");

  if (!userId) {
    return new Response(
      JSON.stringify({ success: false, error: "Unauthorized" }),
      {
        status: 401,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  }

  await dbConnect();

  try {
    // Uncomment to restrict access only to admins
    // const accessRights = user.privateMetadata?.accessRights as
    //   | string[]
    //   | undefined;
    // if (
    //   accessRights?.includes("all:*") ||
    //   accessRights?.includes("all:submits")
    // ) {
    const escapeRegex = (value: string) =>
      value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const term = (searchValue ?? "").trim();
    // An empty search used to return every user incl. rights and phone.
    if (term.length < 2) {
      return new Response(JSON.stringify({ success: true, data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    const safeSearchValue = escapeRegex(term);

    const users = await User.find({
      $or: [
        { firstName: { $regex: safeSearchValue, $options: "i" } },
        { lastName: { $regex: safeSearchValue, $options: "i" } },
        { emailAddress: { $regex: safeSearchValue, $options: "i" } },
      ],
    })
      // Only what the member picker shows — no rights, team or phone number.
      .select({
        firstName: 1,
        lastName: 1,
        emailAddress: 1,
        createdUserAuthId: 1,
      })
      .limit(20)
      .lean();

    return new Response(JSON.stringify({ success: true, data: users }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
      },
    });
    // } else {
    //   return new Response(
    //     JSON.stringify({ success: false, error: "Unauthorized" }),
    //     {
    //       status: 401,
    //       headers: {
    //         "Content-Type": "application/json",
    //       },
    //     }
    //   );
    // }
  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ success: false }), {
      status: 400,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }
}
