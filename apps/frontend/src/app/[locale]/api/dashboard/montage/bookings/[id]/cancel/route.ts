import { NextRequest } from "next/server";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import { cancelBooking } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import { sendBookingMails } from "@com.synergy/frontend-backend-dashboard/calendar/sendBookingMails";
import { emitEvent } from "@com.synergy/frontend-backend-dashboard/platform/events";
import { forbidden, readJsonBody } from "../../../../_submitWrite";
import { requireMontageViewer } from "../../../_auth";
import {
  booked,
  bookingFailed,
  checkBookingId,
  informsCustomer,
} from "../../../_bookings";
import { companyRoute } from "../../../../_company";

/**
 * Cancels an appointment: { informCustomer }. A Monteur may only give up what
 * they have reserved themselves.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireMontageViewer(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const missing = checkBookingId(params.id);
  if (missing) return missing;
  const body = await readJsonBody(req);

  try {
    if (!ctx.isMontageAdmin) {
      const isOwnReservation = await Booking.exists({
        _id: params.id,
        status: "reserved",
        teamIds: ctx.montageTeamId,
        createdBy: ctx.userId,
      });
      if (!isOwnReservation) return forbidden();
    }
    const { wasActive, submitId } = await cancelBooking(params.id);
    if (wasActive) {
      await emitEvent("bookingCancelled", {
        submitId,
        byUserId: ctx.dbUserId,
        bookingId: params.id,
      });
    }
    const mails = wasActive
      ? await sendBookingMails(params.id, {
          kind: "cancelled",
          informCustomer: informsCustomer(body),
        })
      : { sent: 0, failed: 0 };
    return booked(params.id, mails, 200);
  } catch (error) {
    return bookingFailed(error);
  }
}

export const POST = companyRoute(handlePost);
