import { NextRequest } from "next/server";
import {
  isObject,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  addNote,
  answerOffer,
  endJob,
  type StoredAssignment,
} from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { listQualifications } from "@com.synergy/frontend-backend-dashboard/portal/crewStore";
import {
  atOwner,
  findJob,
  isOwnerReady,
} from "@com.synergy/frontend-backend-dashboard/portal/guestJobs";
import {
  type GuestNews,
  tellOtherSide,
} from "@com.synergy/frontend-backend-dashboard/portal/guestMails";
import { parseNote } from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import { guestViews } from "@com.synergy/frontend-backend-dashboard/portal/guestViews";
import { missingSentence } from "@com.synergy/frontend-backend-dashboard/portal/qualifications";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import {
  awaitsRelease,
  guestFailed,
  openGuestSide,
  refuseGuest,
} from "../../_guests";
import { badRequest, notFound, readJsonBody } from "../../_submitWrite";
import { refuse } from "../../settings/_settings";

type Context = { params: { jobId: string } };

/**
 * The guest company answers: `{ action: "accept" | "decline" | "end" }` or
 * `{ action: "ask", text }`. Only its admins. Which company the project
 * belongs to comes from the stored job.
 */
async function handlePatch(req: NextRequest, { params }: Context) {
  const gate = await openGuestSide(req);
  if ("error" in gate) return gate.error;
  const { ctx, emailAddresses } = gate;
  const body = await readJsonBody(req);
  const { action, text } = isObject(body)
    ? body
    : ({} as { [k: string]: unknown });
  const { origin } = req.nextUrl;
  try {
    const found = await findJob(params.jobId, emailAddresses);
    if (!found) return notFound();
    const own = ctx.company.id;

    const done = async (job: StoredAssignment, news: GuestNews, note = "") => {
      await tellOtherSide(job, news, origin, note);
      return json({ success: true, data: (await guestViews([job]))[0] });
    };
    // Going away is always possible.
    if (action === "end") {
      if (found.state !== "accepted") return refuseGuest("NOT_OPEN");
      return await done(
        await atOwner(found, (filter) => endJob(filter, "guest", ctx)),
        "endedByGuest"
      );
    }
    if (action === "decline") {
      return await done(
        await atOwner(found, (filter) =>
          answerOffer(filter, "declined", own, ctx)
        ),
        "declined"
      );
    }
    if (action !== "accept" && action !== "ask") return badRequest();
    if (await awaitsRelease(ctx)) return refuseGuest("AWAITS_RELEASE");
    if (!(await isOwnerReady(found))) return refuseGuest("NOT_OPEN");

    if (action === "ask") {
      const note = parseNote(text);
      if ("error" in note) return refuse({ text: note.error });
      return await done(
        await atOwner(found, (filter) =>
          addNote(filter, "guest", note.value, ctx, { guestCompanyId: own })
        ),
        "asked",
        note.value
      );
    }
    const missing = missingSentence(
      found.requirements,
      await listQualifications(),
      todayInVienna()
    );
    if (missing) {
      return json(
        { success: false, error: missing, code: "QUALIFICATION_MISSING" },
        409
      );
    }
    return await done(
      await atOwner(found, (filter) =>
        answerOffer(filter, "accepted", own, ctx)
      ),
      "accepted"
    );
  } catch (error) {
    return guestFailed(error);
  }
}

// Working for others costs nothing: also without a running subscription.
export const PATCH = companyRoute(handlePatch, {
  inReadOnly: true,
  ownOnly: true,
});
