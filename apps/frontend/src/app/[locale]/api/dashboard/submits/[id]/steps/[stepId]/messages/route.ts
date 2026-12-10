import { isValidObjectId, Types } from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { getAuth } from "@clerk/nextjs/server";
import Message from "@com.synergy/frontend-backend-dashboard/message";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import {
  ContentAccessShape,
  SubmitAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import { pickMessageInput } from "@com.synergy/frontend-backend-dashboard/submitInput";
import { json, userCanReadContent } from "../../../../../_auth";
import {
  badRequest,
  failed,
  forbidden,
  mayDoInContent,
  NO_DOCUMENTS_RIGHT,
  notFound,
  openSubmitForWrite,
  readJsonBody,
} from "../../../../../_submitWrite";
import { linkLocale } from "../../../../../_invitations";
import sendMessageNotification from "@com.synergy/frontend-backend-dashboard/sendMessageNotification";

export async function GET(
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
  // Nothing without a login, not even from a public Anfrage.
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
    const step = await Step.findOne({
      _id: stepId,
      submitId,
    }).exec();
    if (!dbSubmit || !step) {
      return NextResponse.json(
        { success: false, error: "Not found" },
        { status: 404 }
      );
    }

    // Same rule as for the step itself: members with read right, admins and
    // "all:submits"; a public step only for those who may read the Anfrage.
    if (!(await userCanReadContent(userId, dbSubmit, step, "messages"))) {
      return NextResponse.json(
        { success: false, error: "Unauthorized or not enough rights" },
        { status: 401 }
      );
    }

    const messages = await Message.find({ stepId: stepId })
      .populate("sentByUserId", "firstName lastName emailAddress")
      .sort({ createdAt: 1 })
      .exec();

    return NextResponse.json(
      {
        success: true,
        data: { submit: { emailAddress: dbSubmit.emailAddress }, messages },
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

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string; stepId: string; locale?: string } }
) {
  const { id: submitId, stepId } = params;
  const gate = await openSubmitForWrite(req, submitId, [stepId]);
  if ("error" in gate) return gate.error;

  try {
    // The step must belong to the Submit of the URL.
    const step = await Step.findOne(
      { _id: stepId, submitId },
      "visibility members"
    ).lean<ContentAccessShape>();
    if (!step) return notFound();
    // Writing needs "Schreiben", files in a message also "Dokumente".
    if (!(await mayDoInContent(gate, step, "messages", "messages"))) {
      return forbidden();
    }

    const input = pickMessageInput(await readJsonBody(req));
    if (!input) return badRequest("Message text is missing");
    if (
      input.assets.length &&
      !(await mayDoInContent(gate, step, "documents", "messages"))
    ) {
      return forbidden(NO_DOCUMENTS_RIGHT);
    }

    // Sender, Submit and step come from the login and the URL. Step messages
    // belong to no chat, but the message model requires a chatId: a fresh id
    // that matches no chat (before, the browser sent a random one).
    const message = await Message.create({
      ...input,
      sentByUserId: gate.ctx.dbUserId,
      submitId,
      stepId,
      chatId: new Types.ObjectId(),
    });

    // The participants of the step get a mail, not the sender.
    try {
      await sendMessageNotification({
        origin: req.nextUrl.origin,
        locale: linkLocale(params.locale),
        submitId,
        stepId,
        message,
      });
    } catch (error) {
      // The message is saved; a failed e-mail must not report an error.
      console.error("sendMessageNotification failed", error);
    }

    return json({ success: true, data: message }, 201);
  } catch (error) {
    return failed(error);
  }
}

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
