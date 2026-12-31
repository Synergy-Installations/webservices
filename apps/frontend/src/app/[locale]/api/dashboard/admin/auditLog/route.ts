import { NextRequest } from "next/server";
import AuditLog from "@com.synergy/frontend-backend-dashboard/auditLog";
import User from "@com.synergy/frontend-backend-dashboard/user";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import {
  AuditEntryIds,
  collectAuditRefs,
  parseAuditQuery,
} from "@com.synergy/frontend-backend-dashboard/audit";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";

/**
 * Änderungsprotokoll for full admins ("all:*"), newest first. Read-only on
 * purpose: no route changes or deletes entries.
 *
 * Query params (all optional, see `parseAuditQuery`): entityType, entityId,
 * submitId, actorId, field, cursor, limit. Answer: `data` (entries),
 * `hasMore`, `nextCursor` (pass as `cursor` for the next page) and the
 * names of the users, Montageteams and steps the entries mention (`users`,
 * `teams`, `steps`, keyed by id), so the list can show names instead of ids.
 * A deleted step keeps the title its deletion entry saved (`label`).
 */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;

  const query = parseAuditQuery(new URL(req.url).searchParams);
  if ("error" in query) {
    return json({ success: false, error: query.error }, 400);
  }

  try {
    const entries = await AuditLog.find(query.filter)
      .sort({ _id: -1 })
      .limit(query.limit + 1)
      .lean<(AuditEntryIds & { _id: unknown })[]>();
    const hasMore = entries.length > query.limit;
    const page = entries.slice(0, query.limit);

    const { userIds, teamIds, stepIds } = collectAuditRefs(page);
    const [users, teams, steps] = await Promise.all([
      userIds.length
        ? User.find({ _id: { $in: userIds } })
            .select({ firstName: 1, lastName: 1, emailAddress: 1 })
            .lean<NamedUser[]>()
        : [],
      teamIds.length
        ? Team.find({ _id: { $in: teamIds } })
            .select({ name: 1 })
            .lean<NamedTeam[]>()
        : [],
      stepIds.length
        ? Step.find({ _id: { $in: stepIds } })
            .select({ title: 1 })
            .lean<NamedStep[]>()
        : [],
    ]);

    // Steps that were deleted since: the title their deletion entry kept.
    const foundSteps = new Set(steps.map((step) => String(step._id)));
    const goneSteps = stepIds.filter((id) => !foundSteps.has(id));
    const deletedSteps = goneSteps.length
      ? await AuditLog.find({
          entityType: "step",
          action: "delete",
          entityId: { $in: goneSteps },
        })
          .select({ entityId: 1, label: 1 })
          .lean<{ entityId: unknown; label?: string | null }[]>()
      : [];

    return json({
      success: true,
      data: page,
      hasMore,
      nextCursor: hasMore ? String(page[page.length - 1]._id) : null,
      users: Object.fromEntries(
        users.map((user) => [
          String(user._id),
          {
            firstName: user.firstName ?? null,
            lastName: user.lastName ?? null,
            emailAddress: user.emailAddress ?? null,
          },
        ])
      ),
      teams: Object.fromEntries(
        teams.map((team) => [String(team._id), { name: team.name ?? null }])
      ),
      steps: Object.fromEntries([
        ...deletedSteps.map((entry) => [
          String(entry.entityId),
          { title: entry.label ?? null, deleted: true },
        ]),
        ...steps.map((step) => [
          String(step._id),
          { title: step.title ?? null },
        ]),
      ]),
    });
  } catch (error) {
    console.error(error);
    return json({ success: false, error: "Server error" }, 500);
  }
}

interface NamedUser {
  _id: unknown;
  firstName?: string | null;
  lastName?: string | null;
  emailAddress?: string | null;
}

interface NamedTeam {
  _id: unknown;
  name?: string | null;
}

interface NamedStep {
  _id: unknown;
  title?: string | null;
}

export const GET = companyRoute(handleGet);
