import { NextRequest } from "next/server";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import MontageTeamApplication from "@com.synergy/frontend-backend-dashboard/montageTeamApplication";
import { featuresFor } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { loadFeatures } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { requireUser, json } from "../_auth";
import { companyRoute } from "../_company";

/**
 * The current user's role + rights as stored in MongoDB. The dashboard UI uses
 * this (instead of Clerk publicMetadata) to decide what to show; every API
 * route still re-checks server-side.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;

  const [team, application, features] = await Promise.all([
    ctx.montageTeamId
      ? Team.findById(ctx.montageTeamId)
          .select({ name: 1, color: 1, active: 1, capabilities: 1 })
          .lean()
      : null,
    MontageTeamApplication.findOne({ userId: ctx.userId })
      .sort({ createdAt: -1 })
      .select({
        companyName: 1,
        status: 1,
        createdAt: 1,
        reviewedAt: 1,
        reviewNote: 1,
        capabilities: 1,
      })
      .lean(),
    loadFeatures(),
  ]);

  return json({
    success: true,
    data: {
      userId: ctx.userId,
      dbUserId: ctx.dbUserId,
      role: ctx.role,
      isAdmin: ctx.isAdmin,
      isMontageAdmin: ctx.isMontageAdmin,
      accessRights: ctx.accessRights,
      montageTeam: team ?? null,
      application: application ?? null,
      features: featuresFor(ctx, features),
    },
  });
}

export const GET = companyRoute(handleGet, { always: true });
