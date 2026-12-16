import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import {
  KNOWN_ACCESS_RIGHTS,
  normalizeAccessRights,
} from "@com.synergy/frontend-backend-dashboard/access";
import { requireUser, json } from "../../../_auth";
import { setWithAudit } from "../../../_audit";

/**
 * Change a user's rights / Montageteam. Body (both optional):
 *   accessRights  — string[] from KNOWN_ACCESS_RIGHTS   (full admins only)
 *   montageTeamId — team id or null to remove            (Montage-admins)
 */
export async function PATCH(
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

  if (body.accessRights !== undefined) {
    if (!ctx.isAdmin) return json({ success: false, error: "Forbidden" }, 403);
    if (!Array.isArray(body.accessRights)) {
      return json({ success: false, error: "INVALID_RIGHTS" }, 400);
    }
    const target = await User.findById(params.id)
      .select({ accessRights: 1 })
      .lean<any>();
    if (!target) return json({ success: false, error: "Not found" }, 404);

    // Rights the user already has may stay even if this UI does not know
    // them (legacy rights copied over from Clerk); only *newly added* rights
    // must come from KNOWN_ACCESS_RIGHTS.
    const current = normalizeAccessRights(target.accessRights);
    const next = normalizeAccessRights(body.accessRights);
    const added = next.filter((r) => !current.includes(r));
    if (
      added.some((r) => !(KNOWN_ACCESS_RIGHTS as readonly string[]).includes(r))
    ) {
      return json({ success: false, error: "UNKNOWN_RIGHT" }, 400);
    }

    // Never remove the last admin (incl. yourself) — nobody could undo it.
    if (current.includes("all:*") && !next.includes("all:*")) {
      const otherAdmins = await User.countDocuments({
        _id: { $ne: params.id },
        accessRights: "all:*", // matches arrays and hand-typed strings
      });
      if (otherAdmins === 0) {
        return json({ success: false, error: "LAST_ADMIN" }, 400);
      }
    }
    update.accessRights = next;
    update.accessRightsSyncedAt = new Date();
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

  // Rights and Montageteam (and with them the role) go into the change log.
  const found = await setWithAudit(
    User,
    { _id: params.id },
    update,
    ctx,
    { entityType: "user", entityId: params.id },
    { runValidators: false }
  );
  if (!found) return json({ success: false, error: "Not found" }, 404);

  const user = await User.findById(params.id)
    .select({
      firstName: 1,
      lastName: 1,
      emailAddress: 1,
      accessRights: 1,
      montageTeamId: 1,
    })
    .lean<any>();
  if (!user) return json({ success: false, error: "Not found" }, 404);
  return json({
    success: true,
    data: { ...user, accessRights: normalizeAccessRights(user.accessRights) },
  });
}
