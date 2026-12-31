import { NextRequest } from "next/server";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import { confirmHold } from "@com.synergy/frontend-backend-dashboard/calendar/confirmHold";
import { notFound } from "../../../../_submitWrite";
import { json, requireMontageAdmin } from "../../../_auth";
import { bookingFailed, checkBookingId } from "../../../_bookings";
import { companyRoute } from "../../../../_company";

/**
 * „Termin fix machen“: the customer has ordered. Works without the switch, so
 * that reservations are not lost when it is turned off.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  const missing = checkBookingId(params.id);
  if (missing) return missing;
  try {
    const booking = await Booking.findById(params.id)
      .select({ inquiryId: 1 })
      .lean<{ inquiryId: unknown }>();
    if (!booking) return notFound();
    const result = await confirmHold(
      String(booking.inquiryId),
      new Date(),
      gate.ctx.userId
    );
    return result.result === "expired" || result.result === "none"
      ? json({ success: false, error: "HOLD_EXPIRED" }, 409)
      : json({ success: true, data: result });
  } catch (error) {
    return bookingFailed(error);
  }
}

export const POST = companyRoute(handlePost);
