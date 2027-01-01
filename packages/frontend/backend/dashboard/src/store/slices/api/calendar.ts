import { api } from "./api";
import { TeamInterface } from "@com.synergy/frontend-backend-dashboard/team";
import { BookingInterface } from "@com.synergy/frontend-backend-dashboard/booking";

export interface CalendarBlock {
  _id: string;
  teamId: string;
  dateKey: string;
  type: "block";
  reason?: string;
}

/** As it arrives in the browser. */
export type CalendarBooking = Omit<BookingInterface, "teamResponses"> & {
  teamResponses?: {
    teamId: string;
    status: "pending" | "accepted" | "declined";
    reason?: string;
  }[];
  /** Instead of kWp, if it is not about Photovoltaik: „Wallbox, 2 Stück“. */
  size?: string;
  /** May open the Anfrage behind it. */
  canOpenSubmit?: boolean;
  /** A Monteur reserved it and may give it up. */
  mayRelease?: boolean;
};

export interface CalendarData {
  teams: TeamInterface[];
  bookings: CalendarBooking[];
  blocks: CalendarBlock[];
  /** Geräte of these bookings. */
  equipment?: { _id: string; name: string; color: string }[];
}

type CalendarResponse = { success: boolean; data: CalendarData };

export const calendarApi = api.injectEndpoints({
  endpoints: (build) => ({
    getCalendar: build.query<
      CalendarResponse,
      { from: string; to: string; teamId?: string }
    >({
      query: ({ from, to, teamId }) => ({
        url: "dashboard/montage/calendar",
        params: teamId ? { from, to, teamId } : { from, to },
      }),
      providesTags: [{ type: "Calendar", id: "LIST" }],
    }),
  }),
});

export const { useGetCalendarQuery } = calendarApi;
