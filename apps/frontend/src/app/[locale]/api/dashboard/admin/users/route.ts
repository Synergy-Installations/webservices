import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import User from "@com.synergy/frontend-backend-dashboard/user";
import { normalizeAccessRights } from "@com.synergy/frontend-backend-dashboard/access";
import { requireUser, json } from "../../_auth";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Admin user list (rights + Montageteam). Query params:
 *   search  — matches name / e-mail (min. 2 chars)
 *   teamId  — members of one Montageteam
 *   scope   — "all" (every user) or "privileged" (default: only users with
 *             rights or a team — what the Teams tab needs)
 *   sort    — "newest" (latest registrations first) or "name" (default)
 *   limit   — page size, max 500; `hasMore` tells whether more exist
 * Accessible to full admins and Montage-admins.
 */
export async function GET(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  if (!gate.ctx.isAdmin && !gate.ctx.isMontageAdmin) {
    return json({ success: false, error: "Forbidden" }, 403);
  }

  const params = new URL(req.url).searchParams;
  const search = (params.get("search") ?? "").trim();
  const teamId = params.get("teamId");
  const scope = params.get("scope") === "all" ? "all" : "privileged";
  const sort = params.get("sort") === "newest" ? "newest" : "name";
  const limit = Math.min(
    Math.max(Number(params.get("limit")) || DEFAULT_LIMIT, 1),
    MAX_LIMIT
  );

  const filter: Record<string, unknown> = {};
  if (teamId) {
    if (!isValidObjectId(teamId)) return json({ success: true, data: [] });
    filter.montageTeamId = teamId;
  } else if (search.length >= 2) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ emailAddress: rx }, { firstName: rx }, { lastName: rx }];
  } else if (scope === "privileged") {
    filter.$or = [
      { "accessRights.0": { $exists: true } },
      // Rights typed by hand in Atlas as a plain string ("all:*").
      { accessRights: { $type: "string", $ne: "" } },
      { montageTeamId: { $ne: null } },
    ];
  }

  const users = await User.find(filter)
    .select({
      firstName: 1,
      lastName: 1,
      emailAddress: 1,
      accessRights: 1,
      montageTeamId: 1,
      createdUserAuthId: 1,
      createdAt: 1,
    })
    .sort(
      sort === "newest"
        ? { createdAt: -1, _id: -1 }
        : { lastName: 1, firstName: 1, _id: 1 }
    )
    .limit(limit + 1)
    .lean();

  return json({
    success: true,
    hasMore: users.length > limit,
    data: users.slice(0, limit).map((u: any) => ({
      ...u,
      accessRights: normalizeAccessRights(u.accessRights),
    })),
  });
}
