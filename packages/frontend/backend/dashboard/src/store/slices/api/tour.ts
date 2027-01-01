import type { TourAction } from "../../../tour/state";
import type { Tour, TourPeople } from "../../../tour/tour";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

/** Also asked again when the sample project goes (companyStart.ts). */
const TOUR = { type: "Companies", id: "TOUR" } as const;
const PEOPLE = { type: "Companies", id: "TOUR_PEOPLE" } as const;
const once = { maxRetries: 0 };

/** The sample project may just have been made. */
const WITH_SAMPLE = ["Submits", { type: "Companies", id: "START" }] as const;

/** „Rundgang“. What is stored belongs to the person who asks. */
export const tourApi = api.injectEndpoints({
  endpoints: (build) => ({
    getTour: build.query<Answer<Tour>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/tour" }),
      // „Me“: functions and rights decide about the chapters.
      providesTags: [TOUR, { type: "Me", id: "SELF" }],
    }),
    changeTour: build.mutation<Answer<Tour>, TourAction>({
      extraOptions: once,
      query: (body) => ({ url: "dashboard/tour", method: "PATCH", body }),
      // The next step is there at once.
      onQueryStarted: async (_action, { dispatch, queryFulfilled }) => {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            tourApi.util.updateQueryData("getTour", undefined, () => data)
          );
        } catch {
          // The panel says so.
        }
      },
      invalidatesTags: (result, _error, action) => [
        ...(result &&
        ["start", "resume", "chapter"].includes(action.do) &&
        result.data.project?.isSample
          ? WITH_SAMPLE
          : []),
        ...(result?.data.state.wasFinished ? [PEOPLE] : []),
      ],
    }),
    resetTourSample: build.mutation<Answer<Tour>, void>({
      extraOptions: once,
      query: () => ({ url: "dashboard/tour/sample", method: "POST" }),
      invalidatesTags: [TOUR, ...WITH_SAMPLE, "Steps", "Messages", "Chats"],
    }),
    getTourPeople: build.query<Answer<TourPeople>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/tour/people" }),
      providesTags: [PEOPLE],
      keepUnusedDataFor: 0,
    }),
  }),
});

export const {
  useGetTourQuery,
  useChangeTourMutation,
  useResetTourSampleMutation,
  useGetTourPeopleQuery,
} = tourApi;
