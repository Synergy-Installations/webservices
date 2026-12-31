import { NextRequest } from "next/server";
import { canSeePrices } from "@com.synergy/frontend-backend-dashboard/access";
import { canInviteToSubmit } from "@com.synergy/frontend-backend-dashboard/invitations";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import {
  assignmentsOf,
  knownGuestCompanies,
  offerJob,
} from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { tellOtherSide } from "@com.synergy/frontend-backend-dashboard/portal/guestMails";
import { parseAssignment } from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import { ownerViews } from "@com.synergy/frontend-backend-dashboard/portal/guestViews";
import { checkRateLimit } from "@com.synergy/frontend-backend-dashboard/rateLimit";
import { json } from "../../../_auth";
import { projectRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { guestFailed, refuseGuest } from "../../../_guests";
import {
  forbidden,
  openSubmitForWrite,
  readJsonBody,
} from "../../../_submitWrite";
import { refuse } from "../../../settings/_settings";

type Context = { params: { id: string } };

/** Letting a company in is handing out rights: the same people may do it. */
async function open(req: NextRequest, submitId: string) {
  const gate = await openSubmitForWrite(req, submitId);
  if ("error" in gate) return gate;
  if (!canInviteToSubmit(gate.ctx, gate.submit)) return { error: forbidden() };
  return gate;
}

/** The guest companies of this project, the newest first. */
async function handleGet(req: NextRequest, { params }: Context) {
  const gate = await open(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    // Also while the function is off: a job that runs can still be ended.
    const jobs = await assignmentsOf(gate.submitId);
    const off = await requireFeature("guestCompanies");
    if (off && !jobs.length) return off;
    return json({
      success: true,
      data: await ownerViews(jobs, canSeePrices(gate.ctx)),
    });
  } catch (error) {
    return guestFailed(error);
  }
}

/** Offers the job to a company, see `parseAssignment`. */
async function handlePost(req: NextRequest, { params }: Context) {
  const gate = await open(req, params.id);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("guestCompanies");
  if (off) return off;
  const parsed = parseAssignment(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  const { value } = parsed;
  // Whoever may not see prices does not agree on any.
  if (!canSeePrices(gate.ctx)) value.amountCents = null;
  try {
    if (value.guestCompanyId) {
      if (value.guestCompanyId === currentCompanyId()) {
        return refuseGuest("OWN_COMPANY");
      }
      // Only companies it worked with: ids say nothing to anybody else.
      if (!(await knownGuestCompanies()).includes(value.guestCompanyId)) {
        return refuseGuest("UNKNOWN_COMPANY");
      }
    }
    const { allowed } = await checkRateLimit("company-invitation", req.headers);
    if (!allowed) {
      return refuse({
        emailAddress:
          "Das waren gerade viele Einladungen. Bitte in einer Stunde weitermachen.",
      });
    }
    const job = await offerJob(gate.submitId, value, gate.ctx);
    const mailSent = await tellOtherSide(job, "offered", req.nextUrl.origin);
    return json(
      {
        success: true,
        data: {
          jobs: await ownerViews(
            await assignmentsOf(gate.submitId),
            canSeePrices(gate.ctx)
          ),
          mailSent,
        },
      },
      201
    );
  } catch (error) {
    return guestFailed(error);
  }
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);
