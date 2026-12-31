import { NextRequest } from "next/server";
import { canSeePrices } from "@com.synergy/frontend-backend-dashboard/access";
import { canInviteToSubmit } from "@com.synergy/frontend-backend-dashboard/invitations";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  addNote,
  assignmentsOf,
  endJob,
} from "@com.synergy/frontend-backend-dashboard/portal/assignmentStore";
import { tellOtherSide } from "@com.synergy/frontend-backend-dashboard/portal/guestMails";
import { parseNote } from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import { ownerViews } from "@com.synergy/frontend-backend-dashboard/portal/guestViews";
import { json } from "../../../../_auth";
import { projectRoute } from "../../../../_company";
import { requireFeature } from "../../../../_features";
import { guestFailed } from "../../../../_guests";
import {
  badRequest,
  forbidden,
  openSubmitForWrite,
  readJsonBody,
} from "../../../../_submitWrite";
import { refuse } from "../../../../settings/_settings";

type Context = { params: { id: string; guestId: string } };

/**
 * `{ action: "answer", text }` or `{ action: "end" }`. Ending works whatever
 * is switched on, also in a company that may only read: it takes access
 * away.
 */
async function handlePatch(req: NextRequest, { params }: Context) {
  const gate = await openSubmitForWrite(req, params.id, [params.guestId]);
  if ("error" in gate) return gate.error;
  const { ctx, submit, submitId } = gate;
  if (!canInviteToSubmit(ctx, submit)) return forbidden();
  const body = await readJsonBody(req);
  const { action, text } = isObject(body)
    ? body
    : ({} as { [k: string]: unknown });
  const filter = { _id: params.guestId, submitId };
  const { origin } = req.nextUrl;
  try {
    if (action === "end") {
      const job = await endJob(filter, "owner", ctx);
      if (job.kind === "job") await tellOtherSide(job, "endedByOwner", origin);
    } else if (action === "answer") {
      const off = await requireFeature("guestCompanies");
      if (off) return off;
      const note = parseNote(text);
      if ("error" in note) return refuse({ text: note.error });
      const job = await addNote(
        { ...filter, kind: "job" },
        "owner",
        note.value,
        ctx
      );
      await tellOtherSide(job, "answered", origin, note.value);
    } else {
      return badRequest();
    }
    return json({
      success: true,
      data: await ownerViews(await assignmentsOf(submitId), canSeePrices(ctx)),
    });
  } catch (error) {
    return guestFailed(error);
  }
}

export const PATCH = projectRoute(handlePatch, { inReadOnly: true });
