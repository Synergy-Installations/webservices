import { isValidObjectId } from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { getAuth } from "@clerk/nextjs/server";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import {
  canReadAllSubmitContent,
  canReadSubmit,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  getAccessContextForUserId,
  getClerkEmailAddresses,
  readableContentFilterFor,
} from "../../../_auth";
import { createSubmitContent } from "../../../_submitWrite";
import { projectRoute } from "../../../_company";

async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id: submitId } = params;
  if (!isValidObjectId(submitId)) {
    return NextResponse.json(
      { success: false, error: "Not found" },
      { status: 404 }
    );
  }
  const { searchParams } = new URL(req.url);
  const stepId = searchParams.get("stepId");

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
    ).exec();
    if (!dbSubmit) {
      return NextResponse.json(
        { success: false, error: "Not found" },
        { status: 404 }
      );
    }

    // Same rule as the inquiry list, the detail view and the steps: whoever
    // may read the inquiry (`canReadSubmit`) gets its public vaults and the
    // vaults they are a member of; admins and "all:submits" get all of them.
    // Before, only public inquiries, members by Clerk id and "all:*" passed —
    // customers, montage admins and "all:submits" got "Unauthorized" for
    // inquiries they could see in the list, and admins who were members of the
    // inquiry only saw their own vaults.
    const ctx = await getAccessContextForUserId(userId);
    if (canReadAllSubmitContent(ctx, "vaults")) {
      // Get the vaults for the submitId without a specific step or
      // get the vaults for the specific step
      const vaults = await Vault.find({ submitId, stepId })
        .sort({ order: 1 })
        .exec();
      return NextResponse.json(
        { success: true, data: { vaults } },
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

    const vaults = await Vault.find({
      submitId,
      stepId,
      ...(await readableContentFilterFor(userId)),
    })
      .sort({ order: 1 })
      .exec();

    return NextResponse.json(
      { success: true, data: { vaults } },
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
  { params }: { params: { id: string } }
) {
  // Needs write access to the Submit; Submit and creator come from the URL
  // and the login (see createSubmitContent).
  return createSubmitContent(req, params.id, Vault, "vaults");
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);
