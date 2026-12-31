import { isValidObjectId } from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import { getAuth } from "@clerk/nextjs/server";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { SubmitAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import { userCanReadContent } from "../../../../_auth";
import { updateSubmitContent } from "../../../../_submitWrite";
import { projectRoute } from "../../../../_company";

async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string; vaultId: string } }
) {
  const { id: submitId, vaultId } = params;
  if (!isValidObjectId(submitId) || !isValidObjectId(vaultId)) {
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
    const submit = await Submit.findById(
      submitId,
      "emailAddress members visibility"
    ).lean<SubmitAccessShape>();
    const vault = await Vault.findOne({
      _id: vaultId,
      submitId,
    }).exec();
    if (!submit || !vault) {
      return NextResponse.json(
        { success: false, error: "Not found" },
        { status: 404 }
      );
    }

    // Members of the document folder, admins and "all:submits" (they see
    // every folder in the list, so they may open each); a public folder only
    // for those who may read the Anfrage.
    if (!(await userCanReadContent(userId, submit, vault, "vaults"))) {
      return NextResponse.json(
        { success: false, error: "Unauthorized or not enough rights" },
        { status: 401 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: { vault },
      },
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

export const GET = projectRoute(handleGet);
export const PUT = projectRoute(handlePut);

// export async function POST(
//   req: NextRequest,
//   { params }: { params: { id: string } }
// ) {
//   const { id } = params; // Extract the ID from the request parameters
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

//   const body: Partial<AssetInterface> = await req.json();
//   try {
//     const accessRights = user.privateMetadata?.accessRights as
//       | string[]
//       | undefined;

//     // User has all access or asset rights
//     if (
//       accessRights?.includes("all:*") ||
//       accessRights?.includes("all:assets")
//     ) {
//       const step = await Step.create({
//         // sentByUserId: dbUser._id,
//         ...body,
//       });
//       return new Response(JSON.stringify({ success: true, data: step }), {
//         status: 201,
//         headers: {
//           "Content-Type": "application/json",
//         },
//       });
//     }

//     const dbUser = await User.findOne({ createdUserAuthId: userId || user.id });
//     const dbSubmit = await Submit.findById(body.submitId);

//     // Check if user has created the submit
//     if (dbUser.emailAddress === dbSubmit.emailAddress) {
//       const step = await Step.create({
//         // sentByUserId: dbUser._id,
//         ...body,
//       });
//       return new Response(JSON.stringify({ success: true, data: step }), {
//         status: 201,
//         headers: {
//           "Content-Type": "application/json",
//         },
//       });
//     }

//     return new Response(
//       JSON.stringify({
//         success: false,
//         error: "Unauthorized or not enough rights",
//       }),
//       {
//         status: 401,
//         headers: {
//           "Content-Type": "application/json",
//         },
//       }
//     );
//   } catch (error) {
//     console.error(error);
//     return new Response(JSON.stringify({ success: false, data: error }), {
//       status: 400,
//       headers: {
//         "Content-Type": "application/json",
//       },
//     });
//   }
// }

async function handlePut(
  req: NextRequest,
  { params }: { params: { id: string; vaultId: string } }
) {
  // Bound to the Submit of the URL; only the fields this user may change
  // (see updateSubmitContent).
  return updateSubmitContent(req, params.id, params.vaultId, Vault, "vaults");
}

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
