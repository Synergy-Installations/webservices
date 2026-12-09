import { api } from "./api";
import { SubmitFields } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";

import type {
  PublicTeam,
  Requirements,
  TeamAssignment,
} from "../../../scheduling/capabilities";

export type { PublicTeam, Requirements, TeamAssignment };

export interface AvailableSlot {
  startDate: string;
  endDate: string;
  workingDays: string[];
  /** Teams that would do the job and what each of them does. */
  teamIds?: string[];
  assignments?: TeamAssignment[];
  uncovered?: string[];
}

export interface BookingAssignmentView {
  teamId: string;
  capabilities: string[];
  labels: string[];
}

export interface ExistingBooking {
  _id: string;
  startDate: string;
  endDate: string;
  workingDays: string[];
  teamIds: string[];
  teamCount: number;
  status: string;
  customerName?: string;
  address?: string;
  kWp?: number;
  components?: string[];
  assignments?: BookingAssignmentView[];
  uncovered?: string[];
  bookedBy?: "customer" | "admin";
  /** Name / colour of the booked teams (customer view has no team list). */
  teams?: { _id: string; name: string; color: string }[];
}

type AvailabilityResponse = {
  success: boolean;
  data: {
    fields: SubmitFields;
    teamCount: number | null;
    requirements: Requirements;
    uncoverable: string[];
    capableTeams: PublicTeam[];
    slots: AvailableSlot[];
    existingBooking: ExistingBooking | null;
    earliestStart: string;
    leadTimeWeeks: number;
  };
};

export type CustomerAvailabilityResponse = {
  success: boolean;
  data: {
    slots: AvailableSlot[];
    teams: PublicTeam[];
    requirements: Requirements;
    uncoverable: string[];
    earliestStart: string;
    leadTimeWeeks: number;
  };
};

export const bookingApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Read-only booking of one Submit — for customers, members and admins. */
    getSubmitBooking: build.query<
      { success: boolean; data: ExistingBooking | null; canBook?: boolean },
      string
    >({
      query: (submitId) => ({ url: `dashboard/submits/${submitId}/booking` }),
      extraOptions: { maxRetries: 0 },
      providesTags: (_r, _e, submitId) => [
        { type: "Bookings", id: "LIST" },
        { type: "Bookings", id: `submit-${submitId}` },
      ],
    }),
    /** Customer self-booking: bookable days for the user's own Submit. */
    getCustomerAvailability: build.query<
      CustomerAvailabilityResponse,
      { submitId: string; teamId?: string | null }
    >({
      query: ({ submitId, teamId }) => ({
        url: `dashboard/submits/${submitId}/booking/availability`,
        params: teamId ? { teamId } : {},
      }),
      extraOptions: { maxRetries: 0 },
      providesTags: (_r, _e, { submitId }) => [
        { type: "Bookings", id: `submit-${submitId}` },
      ],
    }),
    /** Customer self-booking: book / move the user's own Montagetermin. */
    bookSubmit: build.mutation<
      any,
      { submitId: string; startDate: string; teamId?: string | null }
    >({
      query: ({ submitId, ...body }) => ({
        url: `dashboard/submits/${submitId}/booking`,
        method: "POST",
        body,
      }),
      extraOptions: { maxRetries: 0 },
      invalidatesTags: (_r, _e, { submitId }) => [
        { type: "Bookings", id: `submit-${submitId}` },
        { type: "Bookings", id: "LIST" },
        { type: "Calendar", id: "LIST" },
      ],
    }),
    getAvailability: build.query<
      AvailabilityResponse,
      {
        submitId: string;
        teamIds?: string[];
        preferredTeamId?: string | null;
      }
    >({
      query: ({ submitId, teamIds, preferredTeamId }) => ({
        url: "dashboard/montage/availability",
        params: {
          submitId,
          ...(preferredTeamId ? { preferredTeamId } : {}),
          // Explicit Montagefirma(s); omitted = automatic choice.
          ...(teamIds?.length ? { teamIds: teamIds.join(",") } : {}),
        },
      }),
    }),
    scheduleBooking: build.mutation<
      any,
      {
        submitId: string;
        startDate: string;
        teamIds?: string[];
        preferredTeamId?: string | null;
      }
    >({
      query: (body) => ({
        url: "dashboard/montage/bookings/schedule",
        method: "POST",
        body,
      }),
      invalidatesTags: [
        { type: "Calendar", id: "LIST" },
        { type: "Bookings", id: "LIST" },
      ],
    }),
    rescheduleBooking: build.mutation<
      any,
      {
        submitId: string;
        startDate: string;
        teamIds?: string[];
        preferredTeamId?: string | null;
      }
    >({
      query: (body) => ({
        url: "dashboard/montage/bookings/reschedule",
        method: "POST",
        body,
      }),
      invalidatesTags: [
        { type: "Calendar", id: "LIST" },
        { type: "Bookings", id: "LIST" },
      ],
    }),
    cancelBooking: build.mutation<any, string>({
      query: (id) => ({
        url: `dashboard/montage/bookings/${id}/cancel`,
        method: "POST",
      }),
      invalidatesTags: [
        { type: "Calendar", id: "LIST" },
        { type: "Bookings", id: "LIST" },
      ],
    }),
    reassignBooking: build.mutation<
      any,
      { id: string; fromTeamId: string; toTeamId: string }
    >({
      query: ({ id, ...body }) => ({
        url: `dashboard/montage/bookings/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: [{ type: "Calendar", id: "LIST" }],
    }),
    createBlock: build.mutation<
      any,
      { teamId: string; from: string; to: string; reason?: string }
    >({
      query: (body) => ({
        url: "dashboard/montage/blocks",
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Calendar", id: "LIST" }],
    }),
    deleteBlock: build.mutation<any, string>({
      query: (id) => ({
        url: `dashboard/montage/blocks/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: [{ type: "Calendar", id: "LIST" }],
    }),
  }),
});

export const {
  useGetSubmitBookingQuery,
  useGetCustomerAvailabilityQuery,
  useBookSubmitMutation,
  useGetAvailabilityQuery,
  useLazyGetAvailabilityQuery,
  useScheduleBookingMutation,
  useRescheduleBookingMutation,
  useCancelBookingMutation,
  useReassignBookingMutation,
  useCreateBlockMutation,
  useDeleteBlockMutation,
} = bookingApi;
