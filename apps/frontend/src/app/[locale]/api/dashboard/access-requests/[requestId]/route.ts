import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import User from "@com.synergy/frontend-backend-dashboard/user";
import AccessRequest from "@com.synergy/frontend-backend-dashboard/accessRequest";
import type { MemberAccessShape } from "@com.synergy/frontend-backend-dashboard/access";
import {
  canDecideAccessRequest,
  parseAccessDecision,
} from "@com.synergy/frontend-backend-dashboard/accessRequests";
import {
  addMemberRights,
  DEFAULT_MEMBER_RIGHTS,
  personLabel,
  SUBMIT_HEADING_FIELDS,
} from "@com.synergy/frontend-backend-dashboard/invitations";
import { json, requireUser } from "../../_auth";
import { setWithAudit } from "../../_audit";
import {
  badRequest,
  failed,
  forbidden,
  notFound,
  readJsonBody,
} from "../../_submitWrite";
import { InviteeUser, sendInvitation } from "../../_invitations";
import { toObjectId } from "../../_memberAccounts";
import { invitedByName } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { companyOfAccessRequest, projectRoute } from "../../_company";

type Params = { params: { requestId: string; locale?: string } };

const ALREADY_DECIDED = "Dieser Antrag wurde schon entschieden.";

/**
 * Confirm or decline a request for access: `{ decision: "approve" |
 * "reject" }`. Only the admin of the project and members with "Rechte
 * zuteilen" may do it. Confirmed, the person becomes a member with Lesen
 * and Schreiben (in the Änderungsprotokoll) and gets the mail "Sie wurden
 * zum Projekt hinzugefügt". Declined, nobody is told — a mail would name the
 * project to someone who may not see it.
 */
async function handlePost(req: NextRequest, { params }: Params) {
  const { requestId } = params;
  if (!isValidObjectId(requestId)) return notFound();
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;

  const input = parseAccessDecision(await readJsonBody(req));
  if ("error" in input) return badRequest(input.error);

  try {
    await dbConnect();
    const request = await AccessRequest.findById(requestId).lean<{
      _id: unknown;
      submitId: unknown;
      userUid: unknown;
      userAuthId: string;
      emailAddress: string;
      status: string;
    }>();
    if (!request) return notFound();
    const submit = await Submit.findById(
      request.submitId,
      `${SUBMIT_HEADING_FIELDS} members`
    ).lean<{
      _id: unknown;
      title?: string | null;
      data?: unknown;
      manual?: unknown;
      members?: MemberAccessShape[];
    }>();
    if (!submit) return notFound();
    if (!canDecideAccessRequest(ctx, submit)) {
      return forbidden(
        "Entscheiden dürfen nur der Admin des Projekts und wer Rechte zuteilen darf."
      );
    }
    if (request.status !== "pending") {
      return json({ success: false, error: ALREADY_DECIDED }, 409);
    }

    const now = new Date();
    const approve = input.decision === "approve";
    const rights = approve ? [...DEFAULT_MEMBER_RIGHTS] : [];
    // Decided once: of two people clicking at the same time, one wins.
    const claimed = await AccessRequest.findOneAndUpdate(
      { _id: request._id, status: "pending" },
      {
        $set: {
          status: approve ? "approved" : "rejected",
          decidedAt: now,
          decidedBy: { userId: ctx.userId, dbUserId: toObjectId(ctx.dbUserId) },
          rights,
        },
      },
      { new: true }
    ).lean();
    if (!claimed) return json({ success: false, error: ALREADY_DECIDED }, 409);

    const user = await User.findById(
      request.userUid,
      "firstName lastName emailAddress createdUserAuthId"
    ).lean<InviteeUser>();
    const name = personLabel(user) || request.emailAddress;
    if (!approve) {
      return json({
        success: true,
        data: { status: "rejected", message: `Antrag von ${name} abgelehnt.` },
      });
    }

    const submitId = String(request.submitId);
    const userUid = String(request.userUid);
    let members: Record<string, unknown>[];
    try {
      await invitedByName(submitId, userUid);
      members = addMemberRights(
        submit.members,
        { userUid, userAuthId: request.userAuthId, rights },
        now
      );
      const found = await setWithAudit(
        Submit,
        { _id: request.submitId },
        { members },
        ctx,
        { entityType: "submit", entityId: submitId, submitId }
      );
      if (!found) throw new Error("ACCESS_REQUEST_SUBMIT_GONE");
    } catch (error) {
      // Not a member after all: the request stays open.
      await AccessRequest.updateOne(
        { _id: request._id, status: "approved" },
        {
          $set: {
            status: "pending",
            decidedAt: null,
            decidedBy: null,
            rights: [],
          },
        }
      );
      throw error;
    }

    const granted =
      (members.find((member) => String(member.userUid) === userUid)?.rights as
        | string[]
        | undefined) ?? rights;
    const { mailSent } = await sendInvitation({
      req,
      locale: params.locale,
      ctx,
      submit,
      user: user ?? { _id: request.userUid },
      emailAddress: request.emailAddress,
      kind: "added",
      rights: granted,
      now,
    });
    return json({
      success: true,
      data: {
        status: "approved",
        mailSent,
        message: mailSent
          ? `${name} darf jetzt im Projekt mitarbeiten und wurde per E-Mail informiert.`
          : `${name} darf jetzt im Projekt mitarbeiten. Die E-Mail an die Person ging aber nicht hinaus.`,
      },
    });
  } catch (error) {
    return failed(error);
  }
}

export const POST = projectRoute(handlePost, {}, companyOfAccessRequest);
