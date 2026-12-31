import { NextRequest } from "next/server";
import { parsePersonInvitation } from "@com.synergy/frontend-backend-dashboard/companies/people";
import {
  addMember,
  membersById,
} from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { companyIdentity } from "@com.synergy/frontend-backend-dashboard/platform/companyIdentity";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import { recordAudit } from "../../_audit";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import { noticeCompanyAccount } from "../../_companySignIn";
import { requireFeature } from "../../_features";
import { resolveInvitee, sendCompanyInvitation } from "../../_invitations";
import { refuseWithoutRoom } from "../../_limits";
import { loadPeople } from "../../_people";
import { failed, readJsonBody } from "../../_submitWrite";
import { refuse } from "../_settings";

/** Who works in this company. Admins only. */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("companies");
  if (off) return off;
  try {
    return json({ success: true, data: await loadPeople() });
  } catch (error) {
    return failed(error);
  }
}

/**
 * Invites somebody: `{ emailAddress, firstName, lastName, template,
 * montageTeamId }`. They belong to the company from now on; the mail only
 * tells them so.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { locale?: string } }
) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const off = await requireFeature("companies");
  if (off) return off;
  const input = parsePersonInvitation(await readJsonBody(req), ctx.isOperator);
  if ("errors" in input) return refuse(input.errors);
  const { value } = input;

  try {
    if (
      value.montageTeamId &&
      !(await Team.exists({ _id: value.montageTeamId }))
    ) {
      return refuse({ montageTeamId: "Dieses Team gibt es nicht mehr." });
    }
    const full = await refuseWithoutRoom("users");
    if (full) return full;
    const { allowed } = await checkRateLimit("company-invitation", req.headers);
    if (!allowed) {
      return refuse({
        emailAddress:
          "Das waren gerade viele Einladungen. Bitte in einer Stunde weitermachen.",
      });
    }
    const { user, userAuthId } = await resolveInvitee(value);
    const userId = String(user._id);
    if ((await membersById([userId])).has(userId)) {
      return refuse({
        emailAddress: "Diese Person gehört schon zu Ihrer Firma.",
      });
    }
    const given = {
      accessRights: value.accessRights,
      montageTeamId: value.montageTeamId,
    };
    await addMember(userId, given);
    if (userAuthId) await noticeCompanyAccount(userAuthId);
    await recordAudit(
      ctx,
      { entityType: "user", entityId: userId },
      "update",
      { accessRights: [], montageTeamId: null },
      given
    );
    const { mailSent } = await sendCompanyInvitation({
      req,
      locale: params.locale,
      ctx,
      as: "colleague",
      companyName: (await companyIdentity()).name,
      user,
      emailAddress: value.emailAddress,
      hasAccount: !!userAuthId,
    });
    return json(
      { success: true, data: { people: await loadPeople(), mailSent } },
      201
    );
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost, { ownOnly: true });
