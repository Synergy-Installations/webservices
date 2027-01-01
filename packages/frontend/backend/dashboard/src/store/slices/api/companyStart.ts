import type { LegalLink } from "../../../companies/legal";
import type { SignUpInput } from "../../../portal/signUpRules";
import type { StartList } from "../../../portal/startSteps";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

/** See tour.ts: without the sample project it has to be made anew. */
const TOUR = { type: "Companies", id: "TOUR" } as const;
const START = { type: "Companies", id: "START" } as const;
const once = { maxRetries: 0 };

/** „Eigene Firma anlegen“ and „So geht’s los“. */
export const companyStartApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** May this person set up a company? A sentence if not. */
    getSignUp: build.query<
      Answer<{
        problem: string | null;
        terms: LegalLink[];
        /** The website has a page with the prices. */
        hasPrices: boolean;
      }>,
      void
    >({
      query: () => ({ url: "dashboard/company-sign-up" }),
      // The terms may have changed since somebody looked last.
      keepUnusedDataFor: 0,
    }),
    signUpCompany: build.mutation<
      Answer<{ id: string; name: string; awaitsRelease: boolean }>,
      SignUpInput & { textIds: string[] }
    >({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/company-sign-up",
        method: "POST",
        body,
      }),
    }),
    getStart: build.query<Answer<StartList | null>, void>({
      query: () => ({ url: "dashboard/company-start" }),
      providesTags: [START],
    }),
    dismissStart: build.mutation<Answer<StartList | null>, void>({
      extraOptions: once,
      query: () => ({
        url: "dashboard/company-start",
        method: "PATCH",
        body: { dismissed: true },
      }),
      invalidatesTags: [START],
    }),
    makeSample: build.mutation<Answer<StartList | null>, void>({
      extraOptions: once,
      query: () => ({ url: "dashboard/company-start", method: "POST" }),
      invalidatesTags: [START, "Submits"],
    }),
    removeSample: build.mutation<Answer<StartList | null>, void>({
      extraOptions: once,
      query: () => ({ url: "dashboard/company-start", method: "DELETE" }),
      invalidatesTags: [START, TOUR, "Submits", "Steps", "Messages"],
    }),
  }),
});

export const {
  useGetSignUpQuery,
  useSignUpCompanyMutation,
  useGetStartQuery,
  useDismissStartMutation,
  useMakeSampleMutation,
  useRemoveSampleMutation,
} = companyStartApi;
