import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import {
  KNOWN_ACCESS_RIGHTS,
  normalizeAccessRights,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  mayGrant,
  type OwnRole,
  rightsWithRole,
} from "@com.synergy/frontend-backend-dashboard/builder/roles";
import { loadSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import {
  hasOtherAdmin,
  memberDocument,
  membersById,
  settleSignIn,
} from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { isOperatorId } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { requireUser, json } from "../../../_auth";
import { recordChanges, setWithAudit } from "../../../_audit";
import { requireFeature } from "../../../_features";
import { refuseWithoutRoom } from "../../../_limits";
import { companyRoute } from "../../../_company";

/**
 * Change a user's rights / Montageteam. Body (all optional):
 *   accessRights  — string[] from KNOWN_ACCESS_RIGHTS   (full admins only)
 *   roleId        — a role of the company: its rights     (full admins only),
 *                   null: keeps the rights, without a role
 *   montageTeamId — team id or null to remove            (Montage-admins)
 * Both count in this company only. In other companies than the operator the
 * person has to be a member already.
 */
async function handlePatch(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  if (!isValidObjectId(params.id)) {
    return json({ success: false, error: "Not found" }, 404);
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return json({ success: false, error: "invalid body" }, 400);
  }

  const update: Record<string, unknown> = {};
  const member = memberDocument(params.id);

  let role: OwnRole | null = null;
  if (body.roleId !== undefined) {
    if (!ctx.isAdmin) return json({ success: false, error: "Forbidden" }, 403);
    const off = await requireFeature("ownRoles");
    if (off) return off;
    if (body.roleId !== null) {
      const { roles } = await loadSetup("roles");
      role = roles.find(({ id }) => id === body.roleId) ?? null;
      if (!role) return json({ success: false, error: "ROLE_NOT_FOUND" }, 404);
    }
    update.roleId = role?.id ?? null;
  }

  if (role || body.accessRights !== undefined) {
    if (!ctx.isAdmin) return json({ success: false, error: "Forbidden" }, 403);
    if (!role && !Array.isArray(body.accessRights)) {
      return json({ success: false, error: "INVALID_RIGHTS" }, 400);
    }
    const target = await member.model
      .findOne(member.filter)
      .select({ accessRights: 1, roleId: 1 })
      .lean<any>();
    if (!target) return json({ success: false, error: "Not found" }, 404);

    // Rights the user already has may stay even if this UI does not know
    // them (legacy rights copied over from Clerk); only *newly added* rights
    // must come from KNOWN_ACCESS_RIGHTS.
    const current = normalizeAccessRights(target.accessRights);
    const next = role
      ? rightsWithRole(current, role)
      : normalizeAccessRights(body.accessRights);
    const added = next.filter((r) => !current.includes(r));
    if (!mayGrant(ctx.accessRights, added)) {
      return json({ success: false, error: "Forbidden" }, 403);
    }
    if (
      added.some((r) => !(KNOWN_ACCESS_RIGHTS as readonly string[]).includes(r))
    ) {
      return json({ success: false, error: "UNKNOWN_RIGHT" }, 400);
    }

    // Never remove the last admin (incl. yourself) — nobody could undo it.
    if (current.includes("all:*") && !next.includes("all:*")) {
      if (!(await hasOtherAdmin(params.id))) {
        return json({ success: false, error: "LAST_ADMIN" }, 400);
      }
    }
    update.accessRights = next;
    // Changed by hand: no longer what the role says.
    if (!role && target.roleId) update.roleId = null;
    // The operator's rights once came from Clerk; now they never do again.
    if (isOperatorId(ctx.company.id)) update.accessRightsSyncedAt = new Date();
  }

  if (body.montageTeamId !== undefined) {
    if (!ctx.isMontageAdmin) {
      return json({ success: false, error: "Forbidden" }, 403);
    }
    if (body.montageTeamId === null) {
      update.montageTeamId = null;
    } else {
      if (!isValidObjectId(body.montageTeamId)) {
        return json({ success: false, error: "TEAM_NOT_FOUND" }, 404);
      }
      const team = await Team.exists({ _id: body.montageTeamId });
      if (!team) return json({ success: false, error: "TEAM_NOT_FOUND" }, 404);
      update.montageTeamId = body.montageTeamId;
    }
  }

  if (Object.keys(update).length === 0) {
    return json({ success: false, error: "nothing to update" }, 400);
  }

  // Somebody who had nothing in this company yet: one person more.
  if (!(await membersById([params.id])).has(params.id)) {
    const full = await refuseWithoutRoom("users");
    if (full) return full;
  }

  // Rights and Montageteam (and with them the role) go into the change log.
  const found = await setWithAudit(
    member.model,
    member.filter,
    update,
    ctx,
    { entityType: "user", entityId: params.id },
    { runValidators: false }
  );
  if (!found) return json({ success: false, error: "Not found" }, 404);
  await settleSignIn();
  if (role) {
    await recordChanges(
      ctx,
      { entityType: "user", entityId: params.id },
      "update",
      "value",
      [{ key: "Rolle", before: null, after: role.name }]
    );
  }

  const [user, members] = await Promise.all([
    User.findById(params.id)
      .select({ firstName: 1, lastName: 1, emailAddress: 1 })
      .lean<any>(),
    membersById([params.id]),
  ]);
  if (!user) return json({ success: false, error: "Not found" }, 404);
  const saved = members.get(params.id);
  return json({
    success: true,
    data: {
      ...user,
      accessRights: saved?.accessRights ?? [],
      montageTeamId: saved?.montageTeamId ?? null,
      roleId: saved?.roleId ?? null,
    },
  });
}

export const PATCH = companyRoute(handlePatch, { ownOnly: true });
