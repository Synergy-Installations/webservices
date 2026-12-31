import { NextRequest } from "next/server";
import { reassignBooking } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import { setBookingEquipment } from "@com.synergy/frontend-backend-dashboard/calendar/equipment";
import { parseEquipmentIds } from "@com.synergy/frontend-backend-dashboard/calendar/equipmentList";
import { sendBookingMails } from "@com.synergy/frontend-backend-dashboard/calendar/sendBookingMails";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { requireFeature } from "../../../_features";
import { badRequest, readJsonBody } from "../../../_submitWrite";
import { json, requireMontageAdmin } from "../../_auth";
import { booked, bookingFailed, checkBookingId } from "../../_bookings";
import { companyRoute } from "../../../_company";

/**
 * Changes an appointment that keeps its days: { fromTeamId, toTeamId } gives
 * it to another team (both teams get a mail), { equipmentIds } sets the
 * equipment.
 */
async function handlePatch(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  const missing = checkBookingId(params.id);
  if (missing) return missing;
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();

  try {
    if (body.equipmentIds !== undefined) {
      const off = await requireFeature("equipment");
      if (off) return off;
      const equipmentIds = parseEquipmentIds(body.equipmentIds) ?? [];
      await setBookingEquipment(params.id, equipmentIds);
      return json({ success: true });
    }
    const { fromTeamId, toTeamId } = body;
    if (!isDocumentId(fromTeamId) || !isDocumentId(toTeamId)) {
      return badRequest("fromTeamId and toTeamId required");
    }
    await reassignBooking({ bookingId: params.id, fromTeamId, toTeamId });
    const mails =
      fromTeamId === toTeamId
        ? { sent: 0, failed: 0 }
        : await sendBookingMails(params.id, {
            kind: "booked",
            exchangedTeam: { from: fromTeamId, to: toTeamId },
            byUserId: gate.ctx.userId,
          });
    return booked(params.id, mails, 200);
  } catch (error) {
    return bookingFailed(error);
  }
}

export const PATCH = companyRoute(handlePatch);
