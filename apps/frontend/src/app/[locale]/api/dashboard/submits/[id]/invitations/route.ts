import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  addMemberRights,
  canInviteToSubmit,
  hasAllRights,
  invitationLimitMessage,
  parseInvitationInput,
  SUBMIT_HEADING_FIELDS,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import { json, requireUser } from "../../../_auth";
import { setWithAudit } from "../../../_audit";
import {
  badRequest,
  failed,
  notFound,
  readJsonBody,
} from "../../../_submitWrite";
import {
  checkLimitsFor,
  resolveInvitee,
  sendInvitation,
} from "../../../_invitations";
import { projectRoute } from "../../../_company";
import { invitedByName } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";

type Params = { params: { id: string; locale?: string } };

/**
 * Invite someone into the Anfrage by e-mail: `{ emailAddress, name?,
 * rights? }`. Only the admin of the project and members with "Rechte
 * zuteilen" may do it. People with an account become members at once and get
 * a notice; everyone else is pre-created without a login, becomes a member
 * and gets a sign-up link that leads into the project. Membership changes go
 * into the Änderungsprotokoll.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const { id: submitId } = params;
  if (!isValidObjectId(submitId)) return notFound();

  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;

  const input = parseInvitationInput(await readJsonBody(req));
  if ("error" in input) return badRequest(input.error);

  try {
    await dbConnect();
    const submit = await Submit.findById(submitId)
      .select(`${SUBMIT_HEADING_FIELDS} members`)
      .lean<{
        _id: unknown;
        title?: string;
        data?: unknown;
        manual?: unknown;
        members?: {
          userUid?: unknown;
          userAuthId?: string;
          rights?: string[];
        }[];
      }>();
    if (!submit) return notFound();
    if (!canInviteToSubmit(ctx, submit)) {
      return json(
        {
          success: false,
          error:
            "Einladen dürfen nur der Admin des Projekts und wer Rechte zuteilen darf.",
        },
        403
      );
    }

    const { user, userAuthId } = await resolveInvitee(input);
    const userUid = String(user._id);
    const email = input.emailAddress;

    // Has an account and all these rights already: nothing to do.
    if (userAuthId && hasAllRights(submit.members, userUid, input.rights)) {
      return json({
        success: true,
        data: {
          status: "already-member",
          userUid,
          mailSent: false,
          message: `${email} ist schon Mitglied mit diesen Rechten.`,
        },
      });
    }

    const now = new Date();
    const limit = await checkLimitsFor(submitId, email, now);
    if (!limit.ok) {
      return json(
        { success: false, error: invitationLimitMessage(limit) },
        429
      );
    }

    // Membership first: the person shows up in the list even if the mail
    // does not go out (then "Erneut senden").
    await invitedByName(submitId, userUid);
    const members = addMemberRights(
      submit.members,
      { userUid, userAuthId, rights: input.rights },
      now
    );
    await setWithAudit(Submit, { _id: submitId }, { members }, ctx, {
      entityType: "submit",
      entityId: submitId,
      submitId,
    });
    const rights =
      (members.find((member) => String(member.userUid) === userUid)?.rights as
        | string[]
        | undefined) ?? input.rights;

    const kind = userAuthId ? "added" : "invite";
    const { mailSent } = await sendInvitation({
      req,
      locale: params.locale,
      ctx,
      submit,
      user,
      emailAddress: email,
      kind,
      rights,
      now,
    });

    const message =
      kind === "invite"
        ? mailSent
          ? `Einladung an ${email} gesendet.`
          : `${email} ist eingetragen, aber die E-Mail ging nicht hinaus. Bitte später „Erneut senden“ drücken.`
        : mailSent
          ? `${email} ist jetzt Mitglied und wurde per E-Mail informiert.`
          : `${email} ist jetzt Mitglied. Die E-Mail an die Person ging aber nicht hinaus.`;
    return json({
      success: true,
      data: {
        status: kind === "invite" ? "invited" : "added",
        userUid,
        mailSent,
        message,
      },
    });
  } catch (error) {
    return failed(error);
  }
}

export const POST = projectRoute(handlePost, { costs: "mail" });
