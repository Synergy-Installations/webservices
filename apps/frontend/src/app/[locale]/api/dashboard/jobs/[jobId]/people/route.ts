import { NextRequest } from "next/server";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { membersById } from "@com.synergy/frontend-backend-dashboard/platform/companyMembers";
import { setPeople } from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import {
  atOwner,
  findJob,
} from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import { ASSIGNMENT_LIMITS } from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import { guestViews } from "@com.synergy/frontend-backend-dashboard/portal/guestViews";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { guestFailed, openGuestSide, refuseGuest } from "../../../_guests";
import { badRequest, notFound, readJsonBody } from "../../../_submitWrite";

type Context = { params: { jobId: string } };

/**
 * `{ userIds }`: who of the guest company works in the project, all of them.
 * Only people of this company, and only with the rights of the job.
 */
async function handlePut(req: NextRequest, { params }: Context) {
  const gate = await openGuestSide(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const sent = isObject(body) ? body.userIds : null;
  if (
    !Array.isArray(sent) ||
    sent.length > ASSIGNMENT_LIMITS.people ||
    !sent.every(isDocumentId)
  ) {
    return badRequest();
  }
  try {
    // By the company only: whoever got the mail has to accept first.
    const found = await findJob(params.jobId, []);
    if (!found) return notFound();
    if (found.state !== "accepted") return refuseGuest("ENDED");
    const userIds = Array.from(new Set(sent.map((id) => id.toLowerCase())));
    const own = await membersById(userIds);
    if (!userIds.every((id) => own.has(id))) return badRequest();
    const save = (ids: string[]) =>
      atOwner(found, (filter) => setPeople(filter, ids, gate.ctx));
    let { job, refused } = await save(userIds);
    // Somebody may have left the company at this very moment.
    const still = await membersById(userIds);
    if (still.size < own.size) {
      ({ job, refused } = await save(userIds.filter((id) => still.has(id))));
    }
    const [view] = await guestViews([job]);
    return json({ success: true, data: { job: view, refused } });
  } catch (error) {
    return guestFailed(error);
  }
}

export const PUT = companyRoute(handlePut, { inReadOnly: true, ownOnly: true });
