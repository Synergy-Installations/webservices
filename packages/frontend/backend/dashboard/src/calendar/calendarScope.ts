/**
 * What of the Montagekalender somebody gets to see — pure. The routes filter
 * with it, so that the days and customers of other teams never leave the
 * server.
 */
import type { AccessContext } from "../auth/access";
import type { BookingTeamResponse } from "../db/models/booking";
import { omitFields } from "../platform/inputs";

type Viewer = Pick<
  AccessContext,
  "isMontageAdmin" | "montageTeamId" | "userId"
>;

/** Null: all teams. A Monteur always gets the own team, whatever is asked. */
export const calendarTeam = (
  viewer: Viewer,
  asked: string | null
): string | null => {
  if (viewer.isMontageAdmin) return asked || null;
  // The route has refused everybody without a team; never "all" by accident.
  if (!viewer.montageTeamId) throw new Error("NO_TEAM");
  return viewer.montageTeamId;
};

/** A booking without what only concerns the office and the other teams. */
export function bookingForViewer(
  viewer: Viewer,
  booking: {
    teamResponses?: BookingTeamResponse[];
    status?: string;
    createdBy?: string;
  }
) {
  if (viewer.isMontageAdmin) return booking;
  return {
    ...omitFields(booking as Record<string, unknown>, ["createdBy", "effort"]),
    teamResponses: (booking.teamResponses ?? []).filter(
      (entry) => String(entry.teamId) === viewer.montageTeamId
    ),
    /** Reserved by themselves, so they may give it up. */
    mayRelease:
      booking.status === "reserved" && booking.createdBy === viewer.userId,
  };
}
