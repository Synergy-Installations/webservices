import { api } from "./api";
import { SubmitFields } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";

import type {
  PublicTeam,
  Requirements,
  TeamAssignment,
} from "../../../scheduling/capabilities";

import type { EquipmentEntry } from "../../../calendar/equipmentList";
import type { SubstituteTeam } from "../../../calendar/teamResponse";
import type { DurationOption, WorkFactor } from "../../../scheduling/duration";
import type { AppointmentPart } from "../../../scheduling/splitAppointments";

export type { PublicTeam, Requirements, TeamAssignment };

/** What the office or a Montageteam plans (see montage/_bookings.ts). */
export interface PlanInput {
  submitId: string;
  startDate: string;
  teamIds?: string[];
  preferredTeamId?: string | null;
  /** Only reserved, until the end of this day. */
  reservedUntil?: string;
  workFactors?: WorkFactor[];
  fixedDays?: number | null;
  /** Only these services of the project; [] for all. */
  serviceKeys?: string[];
  equipmentIds?: string[];
  informCustomer?: boolean;
}

/** `mailsFailed`: it is booked, but somebody did not get the mail. */
type BookedAnswer = {
  success: boolean;
  data?: { bookingId: string; mailsFailed?: boolean };
};

/** The duration as planned, and what the office may change about it. */
export interface PlannedDuration {
  days: number;
  /** How it comes about, one line each. */
  lines: string[];
  /** Null: „Dauer nach Aufwand“ is off. */
  options: DurationOption[] | null;
  factors: WorkFactor[];
  fixedDays: number | null;
}

/** What the appointment is about; null: nobody chose any services. */
export interface PlannedServices {
  all: { key: string; name: string }[];
  /** [] = all of them. */
  chosen: string[];
  /** „Heizlast“: without it the duration is only a guess. */
  missing: string[];
  /** No team can do everything: how it could be split. */
  split: (AppointmentPart & { days: number })[] | null;
}

const PLANNED = [
  { type: "Calendar", id: "LIST" },
  { type: "Bookings", id: "LIST" },
  { type: "Equipment", id: "TAKEN" },
] as const;
// Booking twice is worse than an error: never send it again by itself.
const once = { maxRetries: 0 };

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
  reservedUntil?: string;
  reservationExpiresAt?: string;
  equipmentIds?: string[];
  informCustomer?: boolean;
  customerName?: string;
  address?: string;
  kWp?: number;
  /** Instead of kWp, if it is not about Photovoltaik: „Wallbox, 2 Stück“. */
  size?: string;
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
    /** `powerFrom`: the answers, or the offer the customer accepted. */
    fields: SubmitFields & { powerFrom?: "answers" | "offer" };
    teamCount: number | null;
    requirements: Requirements;
    uncoverable: string[];
    capableTeams: PublicTeam[];
    slots: AvailableSlot[];
    existingBooking: ExistingBooking | null;
    isPowerMissing: boolean;
    duration: PlannedDuration;
    services: PlannedServices | null;
    /** Standard length of a reservation, in days. */
    holdDays: number;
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
      {
        success: boolean;
        data: ExistingBooking | null;
        canBook?: boolean;
        /** A Monteur may reserve it for the own team. */
        canReserve?: boolean;
      },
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
        workFactors?: WorkFactor[];
        /** "" for: by the rules; undefined for: as booked. */
        fixedDays?: number | "";
        /** [] for all services; undefined for: as booked. */
        serviceKeys?: string[];
      }
    >({
      extraOptions: { maxRetries: 1 },
      query: ({
        submitId,
        teamIds,
        preferredTeamId,
        workFactors,
        fixedDays,
        serviceKeys,
      }) => ({
        url: "dashboard/montage/availability",
        params: {
          submitId,
          ...(preferredTeamId ? { preferredTeamId } : {}),
          // Explicit Montagefirma(s); omitted = automatic choice.
          ...(teamIds?.length ? { teamIds: teamIds.join(",") } : {}),
          ...(workFactors ? { workFactors: workFactors.join(",") } : {}),
          ...(fixedDays !== undefined ? { fixedDays } : {}),
          ...(serviceKeys ? { services: serviceKeys.join(",") } : {}),
        },
      }),
    }),
    scheduleBooking: build.mutation<BookedAnswer, PlanInput>({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/montage/bookings/schedule",
        method: "POST",
        body,
      }),
      invalidatesTags: PLANNED,
    }),
    rescheduleBooking: build.mutation<BookedAnswer, PlanInput>({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/montage/bookings/reschedule",
        method: "POST",
        body,
      }),
      invalidatesTags: PLANNED,
    }),
    cancelBooking: build.mutation<
      BookedAnswer,
      { id: string; informCustomer: boolean }
    >({
      extraOptions: once,
      query: ({ id, informCustomer }) => ({
        url: `dashboard/montage/bookings/${id}/cancel`,
        method: "POST",
        body: { informCustomer },
      }),
      invalidatesTags: PLANNED,
    }),
    /** „Termin fix machen“ */
    confirmReservation: build.mutation<BookedAnswer, string>({
      extraOptions: once,
      query: (id) => ({
        url: `dashboard/montage/bookings/${id}/confirm`,
        method: "POST",
      }),
      invalidatesTags: PLANNED,
    }),
    reassignBooking: build.mutation<
      BookedAnswer,
      { id: string; fromTeamId: string; toTeamId: string }
    >({
      extraOptions: once,
      query: ({ id, ...body }) => ({
        url: `dashboard/montage/bookings/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: PLANNED,
    }),
    /** „Bitte bestätigen“; `teamId` only from the office. */
    answerBooking: build.mutation<
      BookedAnswer,
      { id: string; teamId?: string; accepted: boolean; reason?: string }
    >({
      extraOptions: once,
      query: ({ id, ...body }) => ({
        url: `dashboard/montage/bookings/${id}/response`,
        method: "POST",
        body,
      }),
      invalidatesTags: PLANNED,
    }),
    /** Teams that are free on the days of a team that said no. */
    getSubstitutes: build.query<
      { success: boolean; data: SubstituteTeam[] },
      { id: string; teamId: string }
    >({
      extraOptions: { maxRetries: 1 },
      query: ({ id, teamId }) => ({
        url: `dashboard/montage/bookings/${id}/response`,
        params: { teamId },
      }),
      providesTags: [{ type: "Bookings", id: "LIST" }],
    }),
    /** Geräte; with `days` also what is taken by others on them. */
    getEquipment: build.query<
      { success: boolean; data: EquipmentEntry[] },
      { days?: string[]; submitId?: string } | void
    >({
      extraOptions: { maxRetries: 1 },
      query: (asked) => ({
        url: "dashboard/montage/equipment",
        params: asked
          ? {
              ...(asked.days?.length ? { days: asked.days.join(",") } : {}),
              ...(asked.submitId ? { submitId: asked.submitId } : {}),
            }
          : {},
      }),
      providesTags: [
        { type: "Equipment", id: "LIST" },
        { type: "Equipment", id: "TAKEN" },
      ],
    }),
    addEquipment: build.mutation<unknown, { name: string; color: string }>({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/montage/equipment",
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Equipment", id: "LIST" }],
    }),
    updateEquipment: build.mutation<
      unknown,
      { id: string; name?: string; color?: string; active?: boolean }
    >({
      extraOptions: once,
      query: ({ id, ...body }) => ({
        url: `dashboard/montage/equipment/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: [
        { type: "Equipment", id: "LIST" },
        { type: "Calendar", id: "LIST" },
      ],
    }),
    setBookingEquipment: build.mutation<
      unknown,
      { id: string; equipmentIds: string[] }
    >({
      extraOptions: once,
      query: ({ id, equipmentIds }) => ({
        url: `dashboard/montage/bookings/${id}`,
        method: "PATCH",
        body: { equipmentIds },
      }),
      invalidatesTags: PLANNED,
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
  useConfirmReservationMutation,
  useReassignBookingMutation,
  useAnswerBookingMutation,
  useGetSubstitutesQuery,
  useGetEquipmentQuery,
  useAddEquipmentMutation,
  useUpdateEquipmentMutation,
  useSetBookingEquipmentMutation,
  useCreateBlockMutation,
  useDeleteBlockMutation,
} = bookingApi;
