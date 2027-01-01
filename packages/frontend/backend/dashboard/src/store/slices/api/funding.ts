import type { FundingErrors, FundingInput } from "../../../adviser/funding";
import type { AdviserProduct } from "../../../adviser/topics";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export interface StoredFunding extends FundingInput {
  _id: string;
}
/** What the routes answer when a field is wrong. */
export interface FundingProblem {
  error?: string;
  fields?: FundingErrors;
}

const LIST = [{ type: "Settings", id: "FUNDING" }] as const;

/** „Förderungen“. For the office only; the routes check that. */
export const fundingApi = api.injectEndpoints({
  endpoints: (build) => ({
    getFunding: build.query<
      Answer<StoredFunding[]> & {
        /** What fits the „Leistungen“; missing while they are off. */
        offered?: AdviserProduct[];
      },
      void
    >({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/funding" }),
      providesTags: LIST,
    }),
    saveFunding: build.mutation<
      Answer<StoredFunding>,
      { id: string | null; funding: FundingInput }
    >({
      // A refused value is an answer, not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: ({ id, funding }) => ({
        url: `dashboard/funding${id ? `/${id}` : ""}`,
        method: id ? "PUT" : "POST",
        body: funding,
      }),
      invalidatesTags: LIST,
    }),
    deleteFunding: build.mutation<{ success: boolean }, string>({
      extraOptions: { maxRetries: 0 },
      query: (id) => ({ url: `dashboard/funding/${id}`, method: "DELETE" }),
      invalidatesTags: LIST,
    }),
  }),
});

export const {
  useGetFundingQuery,
  useSaveFundingMutation,
  useDeleteFundingMutation,
} = fundingApi;
