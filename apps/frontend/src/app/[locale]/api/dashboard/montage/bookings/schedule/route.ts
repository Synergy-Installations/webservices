import { NextRequest } from "next/server";
import {
  reserveSubmit,
  scheduleSubmit,
} from "@com.synergy/frontend-backend-dashboard/montageBooking";
import { emitPlaced } from "@com.synergy/frontend-backend-dashboard/calendar/bookingEvents";
import { sendPlacedMails } from "@com.synergy/frontend-backend-dashboard/calendar/sendBookingMails";
import { readJsonBody } from "../../../_submitWrite";
import { requireMontageViewer } from "../../_auth";
import { booked, bookingFailed, readPlan } from "../../_bookings";
import { companyRoute } from "../../../_company";

/**
 * Plans an Anfrage: fixed, or with `reservedUntil` reserved until that day
 * (also by a Monteur for the own team, see readPlan). A conflict maps to HTTP
 * 409 so the client can re-fetch availability and re-pick.
 */
async function handlePost(req: NextRequest) {
  const gate = await requireMontageViewer(req);
  if ("error" in gate) return gate.error;
  const plan = await readPlan(gate.ctx, await readJsonBody(req));
  if ("error" in plan) return plan.error;
  try {
    const { reservedUntil, ...wish } = plan;
    const result = reservedUntil
      ? await reserveSubmit({ ...wish, reservedUntil })
      : await scheduleSubmit(wish);
    await emitPlaced(result, {
      submitId: plan.submitId,
      byUserId: gate.ctx.dbUserId,
    });
    return booked(
      result.bookingId,
      await sendPlacedMails(result, { byUserId: gate.ctx.userId })
    );
  } catch (error) {
    return bookingFailed(error);
  }
}

export const POST = companyRoute(handlePost);
