import { NextRequest } from "next/server";
import GuestAssignment from "@com.synergy/frontend-backend-dashboard/models/guestAssignment";
import { findCompany } from "@com.synergy/frontend-backend-dashboard/platform/companies";
import { membersById } from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import {
  isDocumentId,
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  endJob,
  setPeople,
} from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { atOwner } from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import { ASSIGNMENT_LIMITS } from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import { companyRoute } from "../../_company";
import { guestFailed, refuseGuest } from "../../_guests";
import { findCustomerId } from "../../_memberAccounts";
import {
  badRequest,
  forbidden,
  notFound,
  readJsonBody,
} from "../../_submitWrite";
import {
  answerProjects,
  openCustomerSide,
  ownProjects,
} from "../_customerProjects";

type Context = { params: { projectId: string } };

const MAX_LENGTH = 60;

/**
 * `{ projectNumber, costCentre, userIds }`: how the company keeps the
 * project, and who of it reads along and agrees. For its office.
 */
async function handlePut(req: NextRequest, { params }: Context) {
  const gate = await openCustomerSide(req);
  if ("error" in gate) return gate.error;
  if (!gate.isOffice) return forbidden();
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();
  const sent = body.userIds;
  if (
    !Array.isArray(sent) ||
    sent.length > ASSIGNMENT_LIMITS.people ||
    !sent.every(isDocumentId)
  ) {
    return badRequest();
  }
  try {
    const [link] = await ownProjects(gate, params.projectId);
    if (!link) return notFound();
    const userIds = Array.from(new Set(sent.map((id) => id.toLowerCase())));
    const own = await membersById(userIds);
    if (!userIds.every((id) => own.has(id))) return badRequest();
    if ((await findCompany(link.tenantId))?.state !== "active") {
      return refuseGuest("OWNER_CLOSED");
    }
    const save = async (
      filter: Record<string, unknown>,
      ids: readonly string[]
    ) =>
      setPeople(filter, ids, gate.ctx, await findCustomerId(link.emailAddress));
    const { refused } = await atOwner(link, async (filter) => {
      await GuestAssignment.updateOne(filter, {
        $set: {
          projectNumber: readText(body.projectNumber).slice(0, MAX_LENGTH),
          costCentre: readText(body.costCentre).slice(0, MAX_LENGTH),
        },
      });
      return save(filter, userIds);
    });
    // Somebody may have left the company at this very moment.
    const still = await membersById(userIds);
    if (still.size < own.size) {
      await atOwner(link, (filter) =>
        save(
          filter,
          userIds.filter((id) => still.has(id))
        )
      );
    }
    return await answerProjects(gate, 200, refused);
  } catch (error) {
    return guestFailed(error);
  }
}

/** The project is the customer's own again; everybody else is out. */
async function handleDelete(req: NextRequest, { params }: Context) {
  const gate = await openCustomerSide(req);
  if ("error" in gate) return gate.error;
  try {
    const [link] = await ownProjects(gate, params.projectId);
    if (!link) return notFound();
    const isOwn = String(link.createdBy) === gate.ctx.dbUserId;
    if (!gate.isOffice && !isOwn) return forbidden();
    await atOwner(link, (filter) => endJob(filter, "guest", gate.ctx));
    return await answerProjects(gate);
  } catch (error) {
    return guestFailed(error);
  }
}

export const PUT = companyRoute(handlePut, { ownOnly: true });
export const DELETE = companyRoute(handleDelete, {
  inReadOnly: true,
  ownOnly: true,
});
