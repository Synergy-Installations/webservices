import { NextRequest } from "next/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { isValidObjectId } from "mongoose";
import { scheduleSubmit } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { emitPlaced } from "@com.synergy/frontend-backend-dashboard/calendar/bookingEvents";
import { sendPlacedMails } from "@com.synergy/frontend-backend-dashboard/calendar/sendBookingMails";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { limitReached } from "../../../../../../lib/publicForms/responses";
import { publicRoute } from "../../../dashboard/_company";

/** The funnel books right after creating the Submit; allow some slack. */
const FUNNEL_BOOKING_WINDOW_MS = 2 * 60 * 60 * 1000;

export const runtime = "nodejs";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/**
 * Public (unauthenticated) confirm for the funnel picker. Called right after the
 * Submit is created; kWp / components are re-derived server-side from the saved
 * Submit (trusted), never from the client. A race maps to HTTP 409 so the funnel
 * can ask the customer to re-pick. The booking is bound to the inquiry so it
 * appears on the admin calendar.
 */
async function handlePost(
  req: NextRequest,
  { params: { locale } }: { params: { locale: string } }
) {
  await dbConnect();
  // Switched off, only the office plans. The Anfrage itself is stored.
  if (!(await isFeatureOn("customerSelfBooking"))) {
    return json({ success: false, error: "NOT_BOOKABLE" }, 404);
  }
  try {
    const { submitId, startDate, teamId } = await req.json();
    if (
      typeof submitId !== "string" ||
      typeof startDate !== "string" ||
      !isValidObjectId(submitId)
    ) {
      return json(
        { success: false, error: "submitId and startDate required" },
        400
      );
    }
    // Unauthenticated endpoint: only the funnel that *just* created the Submit
    // may book for it — not anyone who learns an older inquiry id.
    const submit = await Submit.findById(submitId)
      .select({ createdAt: 1 })
      .lean<any>();
    if (
      !submit ||
      Date.now() - new Date(submit.createdAt).getTime() >
        FUNNEL_BOOKING_WINDOW_MS
    ) {
      return json({ success: false, error: "NOT_BOOKABLE" }, 403);
    }
    const limited = await limitReached("montage-booking", req, locale);
    if (limited) return limited;
    const result = await scheduleSubmit({
      submitId,
      startDate,
      // Optional Montageteam the customer would like; teams are otherwise
      // matched to the Submit's components automatically.
      preferredTeamId:
        typeof teamId === "string" && isValidObjectId(teamId) ? teamId : null,
      bookedBy: "customer",
      enforceBookingWindow: true,
    });
    await emitPlaced(result, { submitId, byUserId: null });
    await sendPlacedMails(result, {
      // Typed by a visitor whose e-mail address nobody has checked yet.
      hideAddressFromCustomer: true,
    });
    return json({ success: true, data: { bookingId: result.bookingId } }, 201);
  } catch (error: any) {
    if (error?.name === "ConflictError") {
      return json({ success: false, error: error.code }, 409);
    }
    return json(
      { success: false, error: String(error?.message ?? error) },
      400
    );
  }
}

export const POST = publicRoute(handlePost);
