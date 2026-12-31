import { NextRequest } from "next/server";
import { sendBookingMails } from "@com.synergy/frontend-backend-dashboard/calendar/sendBookingMails";
import {
  answerForTeam,
  findSubstitutes,
  MAX_REASON,
} from "@com.synergy/frontend-backend-dashboard/calendar/teamResponse";
import {
  isDocumentId,
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { requireFeature } from "../../../../_features";
import { badRequest, readJsonBody } from "../../../../_submitWrite";
import {
  json,
  requireMontageAdmin,
  requireMontageViewer,
} from "../../../_auth";
import { booked, bookingFailed, checkBookingId } from "../../../_bookings";
import { companyRoute } from "../../../../_company";

/** For the office: `?teamId=` → teams that could come instead. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  const missing = checkBookingId(params.id);
  if (missing) return missing;
  const teamId = new URL(req.url).searchParams.get("teamId");
  if (!isDocumentId(teamId)) return badRequest("teamId required");
  try {
    return json({
      success: true,
      data: await findSubstitutes(params.id, teamId),
    });
  } catch (error) {
    return bookingFailed(error);
  }
}

/**
 * { accepted, reason } from a Monteur for the own team. The office may enter
 * what it heard on the phone: { teamId, accepted, reason }.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireMontageViewer(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const off = await requireFeature("teamConfirmation");
  if (off) return off;
  const missing = checkBookingId(params.id);
  if (missing) return missing;

  const body = await readJsonBody(req);
  if (!isObject(body) || typeof body.accepted !== "boolean") {
    return badRequest();
  }
  const teamId = ctx.isMontageAdmin ? body.teamId : ctx.montageTeamId;
  if (!isDocumentId(teamId)) return badRequest("teamId required");
  const reason = readText(body.reason);
  if (!body.accepted && !reason) {
    return badRequest("Bitte kurz schreiben, warum es nicht geht.");
  }
  if (reason.length > MAX_REASON) {
    return badRequest(`Bitte höchstens ${MAX_REASON} Zeichen.`);
  }

  try {
    await answerForTeam(params.id, {
      teamId,
      accepted: body.accepted,
      reason,
      byUserId: ctx.userId,
    });
    if (body.accepted) return json({ success: true });
    // Only a proposal: the office decides.
    const substitutes = await findSubstitutes(params.id, teamId);
    const mails = await sendBookingMails(params.id, {
      kind: "declined",
      declined: { teamId, reason },
      byUserId: ctx.userId,
      notes: [
        substitutes.length
          ? `An diesen Tagen frei: ${substitutes
              .slice(0, 5)
              .map(({ name, lacks }) =>
                lacks.length ? `${name} (ohne ${lacks.join(", ")})` : name
              )
              .join("; ")}`
          : "An diesen Tagen ist kein anderes Team frei.",
      ],
    });
    return booked(params.id, mails, 200);
  } catch (error) {
    return bookingFailed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
