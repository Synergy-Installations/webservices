import { NextRequest } from "next/server";
import {
  hasOtherAdmin,
  removeMember,
} from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { recordAudit } from "../../../_audit";
import { json, requireAdmin } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { leaveProjects } from "../../../_memberAccounts";
import { findPerson, loadPeople } from "../../../_people";
import { failed } from "../../../_submitWrite";
import { leaveJobs } from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";

/**
 * Takes somebody out of the company: rights and team first, so that nothing
 * opens any more, then out of every project. At least one admin stays.
 */
async function handleDelete(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const off = await requireFeature("companies");
  if (off) return off;
  try {
    const found = await findPerson(params.id);
    if (!found) return json({ success: false, error: "Not found" }, 404);
    const { person, userAuthId } = found;
    if (
      person.accessRights.includes("all:*") &&
      !(await hasOtherAdmin(person._id))
    ) {
      return json({ success: false, error: "LAST_ADMIN" }, 400);
    }
    await removeMember(person._id);
    await recordAudit(
      ctx,
      { entityType: "user", entityId: person._id },
      "update",
      {
        accessRights: person.accessRights,
        montageTeamId: person.montageTeamId,
      },
      { accessRights: [], montageTeamId: null }
    );
    // Those of other companies too, where they worked for this one.
    await leaveJobs(person._id, ctx);
    const projects = await leaveProjects(
      { userUid: person._id, userAuthId: userAuthId ?? undefined },
      ctx
    );
    return json({
      success: true,
      data: { people: await loadPeople(), projects },
    });
  } catch (error) {
    return failed(error);
  }
}

export const DELETE = companyRoute(handleDelete, { ownOnly: true });
