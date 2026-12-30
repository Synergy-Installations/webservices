import { NextRequest } from "next/server";
import { dbConnect } from "@com.synergy/frontend-backend-dashboard/mongodb";
import { scheduleSubmit } from "@com.synergy/frontend-backend-dashboard/montageBooking";
import {
  parseTeamId,
  parseTeamIds,
} from "@com.synergy/frontend-backend-dashboard/montageAvailability";
import { requireMontageAdmin, json } from "../../_auth";
import { sendMontageBookingEmails } from "../../../../_email/montageBookingEmail";

/**
 * Admin one-shot: schedule an existing Submit onto a team/start day
 * (hold → confirm server-side). A scheduling conflict maps to HTTP 409 so the
 * client can re-fetch availability and re-pick.
 */
export async function POST(req: NextRequest) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  await dbConnect();

  try {
    const { submitId, startDate, teamIds, preferredTeamId } = await req.json();
    if (!submitId || !startDate) {
      return json(
        { success: false, error: "submitId and startDate required" },
        400
      );
    }
    const result = await scheduleSubmit({
      submitId,
      startDate,
      // Optional explicit Montagefirma(s); otherwise teams are matched to the
      // Submit's components automatically (optionally including a preferred team).
      teamIds: parseTeamIds(teamIds),
      preferredTeamId: parseTeamId(preferredTeamId),
      createdBy: gate.admin.userId,
      bookedBy: "admin",
    });
    await sendMontageBookingEmails(String(result.bookingId), "booked");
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
