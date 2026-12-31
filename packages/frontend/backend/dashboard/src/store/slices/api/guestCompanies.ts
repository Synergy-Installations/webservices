import type { Availability, DayState } from "../../../portal/availability";
import type { AssignmentInput } from "../../../portal/guestRules";
import type { GuestJob, OwnerAssignment } from "../../../portal/guestViews";
import type {
  QualificationInput,
  QualificationView,
} from "../../../portal/qualifications";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };
type Day = { day: string; state: DayState };
type Person = { id: string; name: string };
export type OwnAvailability = Availability & { days: Day[] };
export type Qualifications = { list: QualificationView[]; soonDays: number };
export interface CalendarEntry {
  id: string;
  from: string;
  to: string;
  submitId: string;
  title: string;
  /** Company whose project it is; null for an own one. */
  owner: string | null;
}

const once = { maxRetries: 0 };
const JOBS = { type: "Assignments", id: "JOBS" } as const;
const ofProject = (id: string) => ({ type: "Assignments", id }) as const;

/** Guest companies in projects, from both sides. */
export const guestCompaniesApi = api.injectEndpoints({
  endpoints: (build) => ({
    getGuests: build.query<Answer<OwnerAssignment[]>, string>({
      query: (submitId) => ({ url: `dashboard/submits/${submitId}/guests` }),
      providesTags: (_result, _error, id) => [ofProject(id)],
    }),
    offerJob: build.mutation<
      Answer<{ jobs: OwnerAssignment[]; mailSent: boolean }>,
      { submitId: string; job: AssignmentInput }
    >({
      extraOptions: once,
      query: ({ submitId, job }) => ({
        url: `dashboard/submits/${submitId}/guests`,
        method: "POST",
        body: job,
      }),
      invalidatesTags: (_result, _error, { submitId }) => [ofProject(submitId)],
    }),
    updateGuest: build.mutation<
      Answer<OwnerAssignment[]>,
      {
        submitId: string;
        guestId: string;
        change: { action: "end" } | { action: "answer"; text: string };
      }
    >({
      extraOptions: once,
      query: ({ submitId, guestId, change }) => ({
        url: `dashboard/submits/${submitId}/guests/${guestId}`,
        method: "PATCH",
        body: change,
      }),
      invalidatesTags: (_result, _error, { submitId, change }) => [
        ofProject(submitId),
        ...(change.action === "end"
          ? (["Submits", "Submit", "Steps"] as never[])
          : []),
      ],
    }),
    /** Companies this one worked with. */
    getKnownGuests: build.query<Answer<Person[]>, void>({
      query: () => ({ url: "dashboard/guest-companies" }),
      providesTags: [{ type: "Assignments", id: "KNOWN" }],
    }),
    getGuestDays: build.query<
      Answer<Day[] | null>,
      { companyId: string; from: string }
    >({
      query: ({ companyId, from }) => ({
        url: `dashboard/guest-companies/${companyId}/availability`,
        params: { from },
      }),
    }),

    getJobs: build.query<
      Answer<{ jobs: GuestJob[]; people: Person[]; needsCompany: boolean }>,
      void
    >({
      query: () => ({ url: "dashboard/jobs" }),
      providesTags: [JOBS],
    }),
    answerJob: build.mutation<
      Answer<GuestJob>,
      {
        jobId: string;
        answer:
          | { action: "accept" | "decline" | "end" }
          | { action: "ask"; text: string };
      }
    >({
      extraOptions: once,
      query: ({ jobId, answer }) => ({
        url: `dashboard/jobs/${jobId}`,
        method: "PATCH",
        body: answer,
      }),
      invalidatesTags: [JOBS, "Submits", "Availability"],
    }),
    setJobPeople: build.mutation<
      Answer<{ job: GuestJob; refused: string[] }>,
      { jobId: string; userIds: string[] }
    >({
      extraOptions: once,
      query: ({ jobId, userIds }) => ({
        url: `dashboard/jobs/${jobId}/people`,
        method: "PUT",
        body: { userIds },
      }),
      invalidatesTags: [JOBS, "Submits", "Availability"],
    }),
    getJobsCalendar: build.query<
      Answer<{ from: string; to: string; entries: CalendarEntry[] }>,
      string
    >({
      query: (from) => ({ url: "dashboard/jobs/calendar", params: { from } }),
      providesTags: [JOBS, "Calendar"],
    }),

    getAvailability: build.query<Answer<OwnAvailability>, void>({
      query: () => ({ url: "dashboard/crew/availability" }),
      providesTags: ["Availability"],
    }),
    saveAvailability: build.mutation<Answer<OwnAvailability>, Availability>({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/crew/availability",
        method: "PUT",
        body,
      }),
      invalidatesTags: ["Availability"],
    }),
    getQualifications: build.query<Answer<Qualifications>, void>({
      query: () => ({ url: "dashboard/crew/qualifications" }),
      providesTags: ["Qualifications"],
    }),
    saveQualification: build.mutation<
      Answer<Qualifications & { id?: string }>,
      { id: string | null; value: QualificationInput }
    >({
      extraOptions: once,
      query: ({ id, value }) => ({
        url: `dashboard/crew/qualifications${id ? `/${id}` : ""}`,
        method: id ? "PUT" : "POST",
        body: value,
      }),
      invalidatesTags: ["Qualifications", JOBS],
    }),
    uploadProof: build.mutation<
      Answer<Qualifications>,
      { id: string; file: File }
    >({
      extraOptions: once,
      query: ({ id, file }) => ({
        url: `dashboard/crew/qualifications/${id}`,
        method: "PUT",
        params: { name: file.name },
        headers: { "content-type": "application/octet-stream" },
        body: file,
      }),
      invalidatesTags: ["Qualifications"],
    }),
    removeQualification: build.mutation<Answer<Qualifications>, string>({
      extraOptions: once,
      query: (id) => ({
        url: `dashboard/crew/qualifications/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["Qualifications", JOBS],
    }),
  }),
});

export const {
  useGetGuestsQuery,
  useOfferJobMutation,
  useUpdateGuestMutation,
  useGetKnownGuestsQuery,
  useGetGuestDaysQuery,
  useGetJobsQuery,
  useAnswerJobMutation,
  useSetJobPeopleMutation,
  useGetJobsCalendarQuery,
  useGetAvailabilityQuery,
  useSaveAvailabilityMutation,
  useGetQualificationsQuery,
  useSaveQualificationMutation,
  useUploadProofMutation,
  useRemoveQualificationMutation,
} = guestCompaniesApi;
