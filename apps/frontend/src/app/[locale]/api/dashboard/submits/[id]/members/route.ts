import { isValidObjectId } from "mongoose";
import { NextRequest } from "next/server";
import dbConnect from "@com.synergy/frontend-backend-dashboard/mongodb";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Chat from "@com.synergy/frontend-backend-dashboard/chat";
import Vault from "@com.synergy/frontend-backend-dashboard/vault";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Invitation from "@com.synergy/frontend-backend-dashboard/invitation";
import {
  canManageSubmitMembers,
  canReadAllSubmitContent,
  canReadSubmit,
  canSearchUsers,
  ContentAccessShape,
  isReadableContent,
  memberRightsFor,
  SubmitAccessShape,
  SubmitContentKind,
} from "@com.synergy/frontend-backend-dashboard/access";
import { getClerkEmailAddresses, requireUser, json } from "../../../_auth";
import { failed, notFound } from "../../../_submitWrite";
import { findCustomerId, toObjectId } from "../../../_memberAccounts";

type Params = { params: { id: string } };

/**
 * Names of the members of an Anfrage, its customer and the members of its
 * steps, chats and vaults the user can open, for the member lists. Says who
 * is a member of the Anfrage itself (`isProjectMember`) or its customer
 * (`isCustomer`): only they can be given steps. Says who has not signed up
 * yet ("Eingeladen, noch nicht angemeldet") and, for those who manage the
 * members, when the last invitation went out. E-mail addresses only for
 * the office and the participants, not for visitors of a public project.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const { id: submitId } = params;
  if (!isValidObjectId(submitId)) return notFound();

  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;

  try {
    await dbConnect();
    const submit = await Submit.findById(submitId)
      .select("visibility emailAddress members")
      .lean<SubmitAccessShape>();
    if (!submit) return notFound();
    if (
      !(await canReadSubmit(ctx, submit, () =>
        getClerkEmailAddresses(ctx.userId)
      ))
    ) {
      return json({ success: false, error: "Forbidden" }, 403);
    }

    const ids = new Set<string>();
    const addMembers = (members: { userUid?: unknown }[] | undefined) => {
      for (const member of members ?? []) {
        const id = member.userUid != null ? String(member.userUid) : "";
        if (isValidObjectId(id)) ids.add(id);
      }
    };
    addMembers(submit.members);
    const projectMemberIds = new Set(ids);

    const parts: [SubmitContentKind, typeof Step][] = [
      ["steps", Step],
      ["chats", Chat],
      ["vaults", Vault],
    ];
    for (const [kind, model] of parts) {
      const contents = await model
        .find({ submitId }, "visibility members")
        .lean<ContentAccessShape[]>();
      const readAll = canReadAllSubmitContent(ctx, kind);
      for (const content of contents) {
        if (readAll || isReadableContent(content, ctx)) {
          addMembers(content.members);
        }
      }
    }

    const showEmails =
      submit.visibility !== "public" ||
      canSearchUsers(ctx) ||
      memberRightsFor(submit.members, ctx).length > 0;
    const showInvitations = canManageSubmitMembers(ctx, submit);

    // The customer takes part too: the user with the e-mail address of the
    // Anfrage (from the form, or their account). Steps can be given to them.
    // Not for visitors of a public project.
    const customerId = showEmails
      ? await findCustomerId(submit.emailAddress)
      : null;
    if (customerId) ids.add(customerId);

    const users = await User.find(
      { _id: { $in: Array.from(ids) } },
      "firstName lastName emailAddress createdUserAuthId"
    ).lean<
      {
        _id: unknown;
        firstName?: string | null;
        lastName?: string | null;
        emailAddress?: string | null;
        createdUserAuthId?: string | null;
      }[]
    >();

    const lastSent = new Map<string, Date | null>();
    if (showInvitations) {
      const invitations = await Invitation.find(
        { submitId: toObjectId(submitId), status: "pending" },
        "userUid lastSentAt"
      ).lean<{ userUid: unknown; lastSentAt?: Date | null }[]>();
      for (const invitation of invitations) {
        lastSent.set(String(invitation.userUid), invitation.lastSentAt ?? null);
      }
    }

    return json({
      success: true,
      data: {
        users: users.map((user) => {
          const id = String(user._id);
          const hasAccount = !!user.createdUserAuthId;
          return {
            _id: id,
            firstName: user.firstName ?? null,
            lastName: user.lastName ?? null,
            ...(showEmails ? { emailAddress: user.emailAddress ?? null } : {}),
            hasAccount,
            /** Member of the Anfrage itself (can be given steps). */
            isProjectMember: projectMemberIds.has(id),
            isCustomer: id === customerId,
            ...(showInvitations && !hasAccount
              ? { invitation: { lastSentAt: lastSent.get(id) ?? null } }
              : {}),
          };
        }),
      },
    });
  } catch (error) {
    return failed(error);
  }
}
