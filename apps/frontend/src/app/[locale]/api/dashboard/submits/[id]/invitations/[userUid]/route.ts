import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import User from "@com.synergy/frontend-backend-dashboard/user";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import Invitation from "@com.synergy/frontend-backend-dashboard/invitation";
import {
  canInviteToSubmit,
  invitationLimitMessage,
  normalizeEmailAddress,
  removeMember,
  SUBMIT_HEADING_FIELDS,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import { json, requireUser } from "../../../../_auth";
import { failed, notFound } from "../../../../_submitWrite";
import {
  checkLimitsFor,
  InviteeUser,
  revokeClerkInvitation,
  sendInvitation,
} from "../../../../_invitations";
import { leaveSubmitContent, toObjectId } from "../../../../_memberAccounts";
import { projectRoute } from "../../../../_company";
import { changeMembers } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";

type Params = { params: { id: string; userUid: string; locale?: string } };

type SubmitShape = {
  _id: unknown;
  title?: string;
  data?: unknown;
  manual?: unknown;
  emailAddress?: string | null;
  members?: { userUid?: unknown; userAuthId?: string; rights?: string[] }[];
};

/**
 * The open invitation of one member: someone who is a member of the
 * Anfrage but has not signed up yet. Only the admin of the project and
 * members with "Rechte zuteilen" may resend or withdraw it.
 */
async function openInvitation(
  req: NextRequest,
  params: Params["params"]
): Promise<
  | { error: Response }
  | {
      ctx: AccessContext;
      submit: SubmitShape;
      user: InviteeUser;
      member: { rights?: string[] } | undefined;
    }
> {
  const { id: submitId, userUid } = params;
  if (!isValidObjectId(submitId) || !isValidObjectId(userUid)) {
    return { error: notFound() };
  }
  const gate = await requireUser(req);
  if ("error" in gate) return gate;

  await dbConnect();
  const submit = await Submit.findById(submitId)
    .select(`${SUBMIT_HEADING_FIELDS} emailAddress members`)
    .lean<SubmitShape>();
  if (!submit) return { error: notFound() };
  if (!canInviteToSubmit(gate.ctx, submit)) {
    return {
      error: json(
        {
          success: false,
          error:
            "Einladungen verwalten nur der Admin des Projekts und wer Rechte zuteilen darf.",
        },
        403
      ),
    };
  }

  const user = await User.findById(
    userUid,
    "firstName lastName emailAddress createdUserAuthId"
  ).lean<InviteeUser>();
  if (!user) return { error: notFound() };
  if (user.createdUserAuthId) {
    return {
      error: json(
        {
          success: false,
          error:
            "Diese Person hat schon ein Konto. Mitglieder ändern Sie über „Bearbeiten“.",
        },
        409
      ),
    };
  }
  const member = (submit.members ?? []).find(
    (entry) => entry.userUid != null && String(entry.userUid) === userUid
  );
  return { ctx: gate.ctx, submit, user, member };
}

/** "Erneut senden": a new mail with a new sign-up link. */
async function handlePost(req: NextRequest, { params }: Params) {
  try {
    const open = await openInvitation(req, params);
    if ("error" in open) return open.error;
    const { ctx, submit, user, member } = open;
    if (!member) {
      return json(
        { success: false, error: "Diese Person ist kein Mitglied mehr." },
        409
      );
    }
    const email = normalizeEmailAddress(user.emailAddress);
    if (!email) {
      return json(
        {
          success: false,
          error:
            "Für diese Person ist keine gültige E-Mail-Adresse gespeichert.",
        },
        400
      );
    }

    const now = new Date();
    const limit = await checkLimitsFor(params.id, email, now);
    if (!limit.ok) {
      return json(
        { success: false, error: invitationLimitMessage(limit) },
        429
      );
    }

    const { mailSent } = await sendInvitation({
      req,
      locale: params.locale,
      ctx,
      submit,
      user,
      emailAddress: email,
      kind: "invite",
      rights: member.rights ?? ["read"],
      now,
    });
    if (!mailSent) {
      return json(
        {
          success: false,
          error:
            "Die E-Mail ging nicht hinaus. Bitte später noch einmal versuchen.",
        },
        502
      );
    }
    return json({
      success: true,
      data: {
        status: "invited",
        userUid: params.userUid,
        mailSent,
        message: `Einladung an ${email} erneut gesendet.`,
      },
    });
  } catch (error) {
    return failed(error);
  }
}

/**
 * "Entfernen": the person is no longer a member of the Anfrage and the
 * sign-up link stops working. Their user stays (the funnel may use it).
 */
async function handleDelete(req: NextRequest, { params }: Params) {
  try {
    const open = await openInvitation(req, params);
    if ("error" in open) return open.error;
    const { ctx, submit, user, member } = open;
    const submitId = params.id;

    if (member) {
      await leaveSubmitContent(
        submitId,
        submit,
        removeMember(submit.members, params.userUid),
        ctx
      );
      await changeMembers(
        submitId,
        (members) => removeMember(members, params.userUid),
        ctx
      );
    }

    const filter = {
      submitId: toObjectId(submitId),
      userUid: toObjectId(params.userUid),
    };
    const invitation = await Invitation.findOne(
      filter,
      "clerkInvitationId"
    ).lean<{ clerkInvitationId?: string | null }>();
    if (invitation?.clerkInvitationId) {
      await revokeClerkInvitation(invitation.clerkInvitationId);
    }
    await Invitation.updateOne(filter, { $set: { status: "revoked" } });

    return json({
      success: true,
      data: {
        status: "removed",
        userUid: params.userUid,
        mailSent: false,
        message: `${user.emailAddress ?? "Die Person"} ist nicht mehr eingeladen.`,
      },
    });
  } catch (error) {
    return failed(error);
  }
}

export const POST = projectRoute(handlePost);
export const DELETE = projectRoute(handleDelete);
