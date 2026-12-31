import { NextRequest } from "next/server";
import { rescheduleSubmit } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import { sendPlacedMails } from "@com.synergy/frontend-backend-dashboard/calendar/sendBookingMails";
import { readJsonBody } from "../../../_submitWrite";
import { requireMontageAdmin } from "../../_auth";
import { booked, bookingFailed, readPlan } from "../../_bookings";

/**
 * Moves the appointment of an Anfrage (cancel old + book new, atomically). A
 * reservation stays one with `reservedUntil`, else it becomes fixed. A
 * conflict maps to HTTP 409 so the client can re-pick.
 */
export async function POST(req: NextRequest) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  const plan = await readPlan(gate.ctx, await readJsonBody(req));
  if ("error" in plan) return plan.error;
  try {
    const result = await rescheduleSubmit(plan);
    return booked(
      result.bookingId,
      await sendPlacedMails(result, { byUserId: gate.ctx.userId })
    );
  } catch (error) {
    return bookingFailed(error);
  }
}
