import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { arrangementFor } from "@com.synergy/frontend-backend-dashboard/builder/arrangement";
import MontageTeamApplication from "@com.synergy/frontend-backend-dashboard/montageTeamApplication";
import { featuresFor } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { loadFeatures } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import Team from "@com.synergy/frontend-backend-dashboard/team";

/**
 * Rights, team and functions of a person in the company of the frame, for
 * the dashboard to decide what to show; every API route still re-checks
 * server-side.
 */
export async function loadMe(ctx: AccessContext) {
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
  // Without „Eigene Rollen“ everybody is what their rights make them.
  const { roleId, ...plain } = ctx;
  const viewer = roleId && features.ownRoles.active ? ctx : plain;
  const arrangement = await arrangementFor(viewer, features.menuEditor.active);
  return {
    userId: ctx.userId,
    dbUserId: ctx.dbUserId,
    role: ctx.role,
    isAdmin: ctx.isAdmin,
    isMontageAdmin: ctx.isMontageAdmin,
    ...(ctx.worksHere ? { worksHere: ctx.worksHere } : {}),
    accessRights: ctx.accessRights,
    company: ctx.company,
    montageTeam: team ?? null,
    application: application ?? null,
    features: featuresFor(viewer, features),
    ...(arrangement ? { arrangement } : {}),
  };
}
