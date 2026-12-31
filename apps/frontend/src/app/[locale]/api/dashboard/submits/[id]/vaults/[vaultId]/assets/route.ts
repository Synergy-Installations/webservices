import { isValidObjectId } from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { getAuth } from "@clerk/nextjs/server";
import Asset from "@com.synergy/frontend-backend-dashboard/asset";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import {
  ContentAccessShape,
  SubmitAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import { emitEvent } from "@com.synergy/frontend-backend-dashboard/platform/events";
import { pickAssetInput } from "@com.synergy/frontend-backend-dashboard/submitInput";
import { json, userCanReadContent } from "../../../../../_auth";
import {
  badRequest,
  failed,
  forbidden,
  mayDoInContent,
  notFound,
  openSubmitForWrite,
  readJsonBody,
} from "../../../../../_submitWrite";
import { projectRoute } from "../../../../../_company";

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
    const dbSubmit = await Submit.findById(
      submitId,
      "emailAddress members visibility"
    ).lean<SubmitAccessShape>();
    const vault = await Vault.findOne({
      _id: vaultId,
      submitId,
    }).exec();
    if (!dbSubmit || !vault) {
      return NextResponse.json(
        { success: false, error: "Not found" },
        { status: 404 }
      );
    }

    // Same rule as for the document folder itself: members with read right,
    // admins and "all:submits"; a public folder only for those who may read
    // the Anfrage.
    if (!(await userCanReadContent(userId, dbSubmit, vault, "assets"))) {
      return NextResponse.json(
        { success: false, error: "Unauthorized or not enough rights" },
        { status: 401 }
      );
    }

    const assets = await Asset.find({
      vaultId,
    })
      .populate("createdByUserId", "firstName lastName emailAddress")
      .sort({ createdAt: 1 })
      .exec();

    return NextResponse.json(
      {
        success: true,
        data: { submit: { emailAddress: dbSubmit.emailAddress }, assets },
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

async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string; vaultId: string } }
) {
  const { id: submitId, vaultId } = params;
  const gate = await openSubmitForWrite(req, submitId, [vaultId]);
  if ("error" in gate) return gate.error;

  try {
    // The vault must belong to the Submit of the URL.
    const vault = await Vault.findOne(
      { _id: vaultId, submitId },
      "visibility members stepId"
    ).lean<ContentAccessShape & { stepId?: unknown }>();
    if (!vault) return notFound();
    // Uploading needs "Dokumente".
    if (!(await mayDoInContent(gate, vault, "documents", "assets"))) {
      return forbidden();
    }

    const input = pickAssetInput(await readJsonBody(req), submitId);
    if (!input) return badRequest("File is missing");

    // Sent again after a lost answer: the folder has the file already.
    const existing = await Asset.findOne({
      submitId,
      vaultId,
      "asset.filePath": input.asset.filePath,
    });
    if (existing) return json({ success: true, data: existing }, 200);

    // Uploader, Submit, vault and step come from the login and the URL.
    const asset = await Asset.create({
      ...input,
      createdByUserId: gate.ctx.dbUserId,
      submitId,
      vaultId,
      ...(vault.stepId ? { stepId: vault.stepId } : {}),
    });
    await emitEvent("fileAdded", {
      submitId,
      byUserId: gate.ctx.dbUserId,
      assetId: String(asset._id),
      vaultId,
    });
    return json({ success: true, data: asset }, 201);
  } catch (error) {
    return failed(error);
  }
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
