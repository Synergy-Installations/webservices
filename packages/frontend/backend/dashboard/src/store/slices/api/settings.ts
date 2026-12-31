import type { AiUsageOverview } from "../../../ai/usage";
import type { Company, CompanyErrors } from "../../../platform/company";
import type {
  FeatureErrors,
  FeatureGroupKey,
  FeatureInput,
  FeatureStates,
} from "../../../platform/features";
import type { MontageConfig } from "../../../scheduling/config";
import type { MontageSettingsErrors } from "../../../scheduling/settingsForm";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export interface MontageSettingsAnswer {
  value: MontageConfig;
  /** For „Auf Standard zurücksetzen“. */
  standard: MontageConfig;
}

/** What a refused save says: a sentence, and one for each wrong field. */
export interface SettingsProblem {
  error: string;
  fields?: FeatureErrors | CompanyErrors | MontageSettingsErrors;
}

/**
 * What was saved counts as loaded at once, so that the form does not look
 * changed until the next answer.
 */
async function keepAnswer<T>(
  saved: Promise<{ data: T }>,
  keep: (answer: T) => void
): Promise<void> {
  try {
    keep((await saved).data);
  } catch {
    // The form says so.
  }
}

/** The settings page. Admins only; the routes check that. */
export const settingsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getFeatureSettings: build.query<Answer<FeatureStates>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/settings/features" }),
      providesTags: [{ type: "Settings", id: "FEATURES" }],
    }),
    saveFeatureSettings: build.mutation<
      Answer<FeatureStates>,
      {
        group: FeatureGroupKey;
        features: Record<string, FeatureInput>;
      }
    >({
      // A refused value is an answer, not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/settings/features",
        method: "PUT",
        body,
      }),
      onQueryStarted: (_body, { dispatch, queryFulfilled }) =>
        keepAnswer(queryFulfilled, (answer) =>
          dispatch(
            settingsApi.util.updateQueryData(
              "getFeatureSettings",
              undefined,
              () => answer
            )
          )
        ),
      // "Me" holds the switches the dashboard shows and hides things by.
      invalidatesTags: [{ type: "Me", id: "SELF" }, "Bookings"],
    }),
    getMontageSettings: build.query<Answer<MontageSettingsAnswer>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/settings/montage" }),
      providesTags: [{ type: "Settings", id: "MONTAGE" }],
    }),
    saveMontageSettings: build.mutation<Answer<MontageSettingsAnswer>, unknown>(
      {
        extraOptions: { maxRetries: 0 },
        query: (body) => ({
          url: "dashboard/settings/montage",
          method: "PUT",
          body,
        }),
        onQueryStarted: (_body, { dispatch, queryFulfilled }) =>
          keepAnswer(queryFulfilled, (answer) =>
            dispatch(
              settingsApi.util.updateQueryData(
                "getMontageSettings",
                undefined,
                () => answer
              )
            )
          ),
        invalidatesTags: ["Calendar"],
      }
    ),
    getAiUsage: build.query<Answer<AiUsageOverview>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/settings/ai-usage" }),
      // Changes without this page: ask again each time it opens.
      keepUnusedDataFor: 0,
    }),
    getCompanySettings: build.query<Answer<Company>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/settings/company" }),
      providesTags: [{ type: "Settings", id: "COMPANY" }],
    }),
    saveCompanySettings: build.mutation<Answer<Company>, Company>({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/settings/company",
        method: "PUT",
        body,
      }),
      onQueryStarted: (_body, { dispatch, queryFulfilled }) =>
        keepAnswer(queryFulfilled, (answer) =>
          dispatch(
            settingsApi.util.updateQueryData(
              "getCompanySettings",
              undefined,
              () => answer
            )
          )
        ),
    }),
  }),
});

export const {
  useGetFeatureSettingsQuery,
  useSaveFeatureSettingsMutation,
  useGetMontageSettingsQuery,
  useSaveMontageSettingsMutation,
  useGetAiUsageQuery,
  useGetCompanySettingsQuery,
  useSaveCompanySettingsMutation,
} = settingsApi;
