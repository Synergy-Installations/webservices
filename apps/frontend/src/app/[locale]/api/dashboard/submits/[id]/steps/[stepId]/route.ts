import { isValidObjectId } from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import { getAuth } from "@clerk/nextjs/server";
import { deleteValues } from "@com.synergy/frontend-backend-dashboard/builder/customValueStore";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import Asset from "@com.synergy/frontend-backend-dashboard/asset";
import {
  askForRemoval,
  pathsOf,
} from "@com.synergy/frontend-backend-dashboard/storage/fileRemoval";
import {
  canManageContentAccess,
  ContentAccessShape,
  SubmitAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  getAccessContextForUserId,
  getClerkEmailAddresses,
  json,
  userCanReadContent,
} from "../../../../_auth";
import {
  failed,
  forbidden,
  notFound,
  openSubmitForWrite,
  updateSubmitContent,
} from "../../../../_submitWrite";
import { recordDeletion } from "../../../../_audit";
import { clearDeletedCurrentStep } from "../../../../_currentStep";
import { stepForUser } from "../../../../_stepView";
import { projectRoute } from "../../../../_company";

/** 403 text for someone who may not delete this step. */
const NO_DELETE_RIGHT =
  "Löschen dürfen nur der Admin und wer bei diesem Schritt „Rechte zuteilen“ hat.";

async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string; stepId: string } }
) {
  const { id: submitId, stepId } = params;
  if (!isValidObjectId(submitId) || !isValidObjectId(stepId)) {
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
    const step = await Step.findOne({
      _id: stepId,
      submitId,
    }).exec();
    if (!submit || !step) {
      return NextResponse.json(
        { success: false, error: "Not found" },
        { status: 404 }
      );
    }

    // Members of the step, admins and "all:submits" (they see every step in
    // the list, so they may open each); a public step only for those who may
    // read the Anfrage.
    if (!(await userCanReadContent(userId, submit, step, "steps"))) {
      return NextResponse.json(
        { success: false, error: "Unauthorized or not enough rights" },
        { status: 403 }
      );
    }

    const view = await stepForUser(
      {
        ctx: await getAccessContextForUserId(userId),
        submit,
        getEmailAddresses: () => getClerkEmailAddresses(userId),
      },
      step
    );
    return NextResponse.json(
      {
        success: true,
        data: { step: view },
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

//   const body: Partial<MessageInterface> = await req.json();
//   try {
//     const accessRights = user.privateMetadata?.accessRights as
//       | string[]
//       | undefined;

//     // User has all access or message rights
//     if (
//       accessRights?.includes("all:*") ||
//       accessRights?.includes("all:messages")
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
  { params }: { params: { id: string; stepId: string; locale?: string } }
) {
  // Bound to the Submit of the URL; only the fields this user may change
  // (see updateSubmitContent). New members get a mail with a link to the
  // step, in this language.
  return updateSubmitContent(
    req,
    params.id,
    params.stepId,
    Step,
    "steps",
    params.locale
  );
}

/**
 * Deletes a step with its chat messages and files. Only who
 * may manage who sees the step: the project's admin and members of the step
 * with "Rechte zuteilen" — editing ("Bearbeiten") is not enough. If it was
 * the current step, the Anfrage has no current step afterwards. Both go into
 * the Änderungsprotokoll; the deletion entry keeps the step's title.
 */
async function handleDelete(
  req: NextRequest,
  { params }: { params: { id: string; stepId: string } }
) {
  const { id: submitId, stepId } = params;
  const gate = await openSubmitForWrite(req, submitId, [stepId]);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;

  try {
    const step = await Step.findOne(
      { _id: stepId, submitId },
      "title visibility members assets tasks.id tasks.photos"
    ).lean<
      ContentAccessShape & {
        title?: string;
        assets?: unknown;
        tasks?: { id: string; photos?: unknown }[];
      }
    >();
    if (!step) return notFound();
    if (!canManageContentAccess(ctx, step, "steps")) {
      return forbidden(NO_DELETE_RIGHT);
    }

    const [sent, stored] = await Promise.all([
      Message.find({ submitId, stepId }, "assets").lean<
        { assets?: unknown }[]
      >(),
      Asset.find({ submitId, stepId }, "asset").lean<{ asset?: unknown }[]>(),
    ]);
    await askForRemoval([
      ...pathsOf(step.assets),
      ...(step.tasks ?? []).flatMap(({ photos }) => pathsOf(photos)),
      ...sent.flatMap(({ assets }) => pathsOf(assets)),
      ...pathsOf(stored.map(({ asset }) => asset)),
    ]);
    const removed = await Step.deleteOne({ _id: stepId, submitId });
    if (!removed.deletedCount) return notFound();
    const [messages] = await Promise.all([
      Message.deleteMany({ submitId, stepId }),
      Asset.deleteMany({ submitId, stepId }),
      deleteValues("step", [stepId]),
      deleteValues(
        "task",
        (step.tasks ?? []).map(({ id }) => id)
      ),
    ]);

    await recordDeletion(
      ctx,
      { entityType: "step", entityId: stepId, submitId },
      step as Record<string, unknown>,
      step.title
    );
    await clearDeletedCurrentStep(submitId, stepId, ctx);

    return json({
      success: true,
      data: { _id: stepId, deletedMessages: messages.deletedCount ?? 0 },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
export const PUT = projectRoute(handlePut);
export const DELETE = projectRoute(handleDelete);
