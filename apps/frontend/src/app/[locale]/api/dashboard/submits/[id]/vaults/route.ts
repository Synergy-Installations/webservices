import { isValidObjectId } from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { clerkClient, getAuth } from "@clerk/nextjs/server";
import { MessageInterface } from "@com.synergy/frontend-backend-dashboard/message";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Vault, {
  VaultInterface,
} from "@com.synergy/frontend-backend-dashboard/vault";
import { GetVaultsInterface } from "@com.synergy/frontend-backend-dashboard/vault";
import {
  canReadAllSubmitContent,
  canReadSubmit,
  readableContentFilter,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  getAccessContextForUserId,
  getClerkEmailAddresses,
} from "../../../_auth";

export async function GET(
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

  const { userId } = getAuth(req);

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
    let allowed = dbSubmit.visibility === "public";
    if (userId) {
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
      allowed = await canReadSubmit(ctx, dbSubmit, () =>
        getClerkEmailAddresses(userId)
      );
    }

    if (!allowed) {
      return NextResponse.json(
        { success: false, error: "Unauthorized or not enough rights" },
        { status: 401 }
      );
    }

    const vaults = await Vault.find({
      submitId,
      stepId,
      ...readableContentFilter(userId),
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

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const { id } = params; // Extract the ID from the request parameters
  const { searchParams } = new URL(req.url);
  const stepId = searchParams.get("stepId");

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

  const body: Partial<VaultInterface> = await req.json();
  try {
    const accessRights = (await getAccessContextForUserId(user.id))
      .accessRights;

    // User has all access or message rights
    if (
      accessRights?.includes("all:*") ||
      accessRights?.includes("all:vaults")
    ) {
      const vault = await Vault.create({
        // sentByUserId: dbUser._id,
        ...body,
      });
      return new Response(JSON.stringify({ success: true, data: vault }), {
        status: 201,
        headers: {
          "Content-Type": "application/json",
        },
      });
    }

    // const dbUser = await User.findOne({ createdUserAuthId: userId || user.id });
    const dbSubmit = await Submit.findById(body.submitId);

    // Check if user has created the submit
    if (
      dbSubmit.visibility === "public" ||
      dbSubmit.members
        .find((right: any) => right.userAuthId === userId)
        .rights.includes("write:vaults")
    ) {
      const vault = await Vault.create({
        // sentByUserId: dbUser._id,
        ...body,
      });
      return new Response(JSON.stringify({ success: true, data: vault }), {
        status: 201,
        headers: {
          "Content-Type": "application/json",
        },
      });
    }

    return new Response(
      JSON.stringify({
        success: false,
        error: "Unauthorized or not enough rights",
      }),
      {
        status: 401,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ success: false, data: error }), {
      status: 400,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }
}
