import { isValidObjectId } from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { clerkClient, getAuth } from "@clerk/nextjs/server";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { canReadSubmit } from "@com.synergy/frontend-backend-dashboard/access";
import {
  getAccessContextForUserId,
  getClerkEmailAddresses,
} from "../../_auth";
import { deleteSubmitWithBookings } from "@com.synergy/frontend-backend-dashboard/montageBooking";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params;
  if (!isValidObjectId(id)) {
    return NextResponse.json(
      { success: false, error: "Not found" },
      { status: 404 }
    );
  }
  await dbConnect();

  try {
    const submit = await Submit.findById(id);
    if (!submit) {
      return NextResponse.json(
        { success: false, error: "Not found" },
        { status: 404 }
      );
    }

    // Public submits are readable without a session; everything else needs a
    // login and the same rule as the inquiry list (`canReadSubmit`: admins,
    // "all:submits", montage admins, members with read right and the
    // customer via verified e-mail). Before, this route only knew public,
    // members by Clerk id and admins, so customers and montage admins saw
    // the project in the list but got "Unauthorized" in the detail view.
    const { userId } = getAuth(req);

    if (!userId) {
      if (submit.visibility === "public") {
        return NextResponse.json({ success: true, data: submit });
      }
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const ctx = await getAccessContextForUserId(userId);
    const allowed = await canReadSubmit(ctx, submit, () =>
      getClerkEmailAddresses(userId)
    );
    if (!allowed) {
      return NextResponse.json(
        { success: false, error: "Unauthorized or not enough rights" },
        { status: 401 }
      );
    }

    return NextResponse.json({ success: true, data: submit });
  } catch (error) {
    console.error("Error fetching submit:", error);
    return new Response(JSON.stringify({ success: false, error: error }), {
      status: 400,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params;

  const { userId } = getAuth(req); // Get the authenticated user's ID from the session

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

  const client = await clerkClient();
  const user = await client.users.getUser(userId);

  await dbConnect();

  try {
    const body = await req.json();
    const accessRights = (await getAccessContextForUserId(user.id))
      .accessRights;

    const submitFormElements: any = Object.values(
      body?.data?.submit?.form || {}
    );
    const updateEmailAddress =
      body?.emailAddress ||
      submitFormElements?.find((form: any) => form.uid === "submit-form-email")
        ?.selected?.inputValue;

    // User has all access rights
    if (accessRights?.includes("all:*")) {
      const submit = await Submit.findByIdAndUpdate(
        id,
        {
          ...body,
          ...(updateEmailAddress !== undefined && {
            emailAddress: updateEmailAddress,
          }),
        },
        {
          runValidators: true,
        }
      );

      if (!submit) {
        return NextResponse.json({ success: false }, { status: 400 });
      }
      return NextResponse.json(
        { success: true, data: submit },
        { status: 200 }
      );
    }
    // Otherwise, check if the user requesting the update is the same as the one who created the submit
    else {
      const submit = await Submit.findOneAndUpdate(
        { _id: id, emailAddress: user.emailAddresses[0].emailAddress },
        {
          ...body,
          ...(updateEmailAddress !== undefined && {
            emailAddress: updateEmailAddress,
          }),
        },
        {
          runValidators: true,
        }
      );

      if (!submit) {
        return NextResponse.json(
          { success: false, data: submit },
          { status: 400 }
        );
      }
      return NextResponse.json(
        { success: true, data: submit },
        { status: 200 }
      );
    }
  } catch (error) {
    return NextResponse.json({ success: false, error: error }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id: submitId } = params; // Extract the ID from the request parameters
  const { userId } = getAuth(req); // Get the authenticated user's ID from the session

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

  if (!isValidObjectId(submitId)) {
    return NextResponse.json(
      { success: false, error: "Not found" },
      { status: 404 }
    );
  }

  await dbConnect();

  try {
    const { accessRights } = await getAccessContextForUserId(userId);

    // Deleting an inquiry also deletes its Montagetermin and customer data,
    // so it is reserved for admins. (Previously any logged-in user could
    // delete "public" submits, and members with the file-upload right
    // "write:vaults" could delete the whole inquiry.)
    if (
      !accessRights.includes("all:*") &&
      !accessRights.includes("all:submits")
    ) {
      return NextResponse.json(
        { success: false, error: "Unauthorized or not enough rights" },
        { status: 403 }
      );
    }

    // Also frees the Montagekalender: bookings + occupied team-days.
    const submit = await deleteSubmitWithBookings(submitId);
    if (submit.deletedSubmit === 0) {
      return NextResponse.json(
        { success: false, error: "Not found" },
        { status: 404 }
      );
    }
    return NextResponse.json({ success: true, data: submit }, { status: 201 });
  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ success: false, data: error }), {
      status: 400,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }

  //   const { id } = params;

  //   await dbConnect();

  //   try {
  //     const deletedItem = await Submit.deleteOne({ _id: id });

  //     if (!deletedItem) {
  //       return NextResponse.json({ success: false }, { status: 400 });
  //     }

  //     return NextResponse.json({ success: true, data: {} }, { status: 200 });
  //   } catch (error) {
  //     return NextResponse.json({ success: false }, { status: 400 });
  //   }
}
