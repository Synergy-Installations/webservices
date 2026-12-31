import { isValidObjectId } from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { getAuth } from "@clerk/nextjs/server";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import {
  canReadAllSubmitContent,
  canReadSubmit,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  getAccessContextForUserId,
  getClerkEmailAddresses,
  readableContentFilterFor,
} from "../../../_auth";
import { stepsForUser } from "../../../_stepView";
import { createSubmitContent } from "../../../_submitWrite";
import { projectRoute } from "../../../_company";

async function handleGet(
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
  // Nothing without a login.
  const { userId } = getAuth(req);
  if (!userId) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  await dbConnect();

  try {
    const dbSubmit = await Submit.findById(
      id,
      "emailAddress members visibility"
    ).exec();
    if (!dbSubmit) {
      return NextResponse.json(
        { success: false, error: "Not found" },
        { status: 404 }
      );
    }

    // Same rule as the inquiry list and the detail route. Before, only
    // "all:*" and the non-grantable "all:steps" saw steps besides public
    // submits and members by Clerk id — users with "all:submits", montage
    // admins and customers got "Unauthorized" for projects they could see in
    // the list.
    const ctx = await getAccessContextForUserId(userId);
    const viewer = {
      ctx,
      submit: dbSubmit,
      getEmailAddresses: () => getClerkEmailAddresses(userId),
    };
    if (canReadAllSubmitContent(ctx, "steps")) {
      const steps = await Step.find({ submitId: id })
        .sort({ order: 1, _id: 1 })
        .exec();
      return NextResponse.json(
        {
          success: true,
          data: { steps: await stepsForUser(viewer, steps) },
        },
        { status: 200 }
      );
    }
    const allowed = await canReadSubmit(ctx, dbSubmit, () =>
      getClerkEmailAddresses(userId)
    );

    if (!allowed) {
      return NextResponse.json(
        { success: false, error: "Unauthorized or not enough rights" },
        { status: 403 }
      );
    }

    // Public steps plus the steps the user is a member of.
    const steps = await Step.find({
      submitId: id,
      ...(await readableContentFilterFor(userId)),
    })
      .sort({ order: 1, _id: 1 })
      .exec();

    return NextResponse.json(
      { success: true, data: { steps: await stepsForUser(viewer, steps) } },
      { status: 200 }
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { success: false, error: error },
      {
        status: 400,
      }
    );
  }
}

async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; locale?: string } }
) {
  // Needs write access to the Submit; Submit and creator come from the URL
  // and the login (see createSubmitContent).
  return createSubmitContent(req, params.id, Step, "steps", params.locale);
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);

// export async function PUT(
//   req: NextRequest,
//   { params }: { params: { id: string } }
// ) {
//   const { id } = params;

//   const { userId } = getAuth(req); // Get the authenticated user's ID from the session

//   if (!userId) {
//     return new Response(
//       JSON.stringify({ success: false, error: "Unauthorized" }),
//       {
//         status: 401,
//         headers: {
//           "Content-Type": "application/json",
//         },
//       }
//     );
//   }

//   const client = await clerkClient();
//   const user = await client.users.getUser(userId);

//   await dbConnect();

//   try {
//     const body = await req.json();
//     const accessRights = user.privateMetadata?.accessRights as
//       | string[]
//       | undefined;

//     // User has all access rights
//     if (accessRights?.includes("all:*")) {
//       const submit = await Submit.findByIdAndUpdate(
//         id,
//         { ...body },
//         {
//           runValidators: true,
//         }
//       );

//       if (!submit) {
//         return NextResponse.json({ success: false }, { status: 400 });
//       }
//       return NextResponse.json(
//         { success: true, data: submit },
//         { status: 200 }
//       );
//     }
//     // Otherwise, check if the user requesting the update is the same as the one who created the submit
//     else {
//       const submit = await Submit.findOneAndUpdate(
//         { _id: id, emailAddress: user.emailAddresses[0].emailAddress },
//         { ...body },
//         {
//           runValidators: true,
//         }
//       );

//       if (!submit) {
//         return NextResponse.json(
//           { success: false, data: submit },
//           { status: 400 }
//         );
//       }
//       return NextResponse.json(
//         { success: true, data: submit },
//         { status: 200 }
//       );
//     }
//   } catch (error) {
//     return NextResponse.json({ success: false }, { status: 400 });
//   }
// }

// export async function DELETE(
//   req: Request,
//   { params }: { params: { id: string } }
// ) {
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
// }
