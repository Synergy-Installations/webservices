import { NextRequest } from "next/server";
import { jobsOfCompany } from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import { guestViews } from "@com.synergy/frontend-backend-dashboard/portal/guestViews";
import { getClerkEmailAddresses, json, requireUser } from "../_auth";
import { companyRoute } from "../_company";
import { guestFailed } from "../_guests";
import { loadPeople } from "../_people";
import { personLabel } from "@com.synergy/frontend-backend-dashboard/invitations";

/**
 * Jobs at other companies: for the admins of the company, and offers to the
 * confirmed address of somebody who has no company yet (`needsCompany`).
 */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  try {
    const isGuest = ctx.role === "customer";
    const isAsked = ctx.isAdmin || isGuest;
    const emailAddresses =
      isAsked && !ctx.support ? await getClerkEmailAddresses(ctx.userId) : [];
    const jobs = !isAsked
      ? []
      : isGuest
        ? // Not of the company of the frame: they do not belong to it.
          (await jobsOfCompany(emailAddresses)).filter(
            ({ guestCompanyId }) => !guestCompanyId
          )
        : await jobsOfCompany(emailAddresses);
    return json({
      success: true,
      data: {
        jobs: await guestViews(jobs),
        // Whom an admin can send.
        people: ctx.isAdmin
          ? (await loadPeople()).map((person) => ({
              id: person._id,
              name: personLabel(person) || person.emailAddress,
            }))
          : [],
        needsCompany: isGuest,
      },
    });
  } catch (error) {
    return guestFailed(error);
  }
}

export const GET = companyRoute(handleGet);
