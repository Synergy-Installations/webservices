import type {
  EvaluationRange,
  EvaluationSection,
} from "../../../closing/evaluation";
import { api } from "./api";

/** „Auswertung“, for who manages Angebote und Preise. */
export const evaluationApi = api.injectEndpoints({
  endpoints: (build) => ({
    getEvaluation: build.query<
      { success: boolean; data: EvaluationSection[] },
      EvaluationRange
    >({
      extraOptions: { maxRetries: 1 },
      query: ({ from, to }) => ({
        url: `dashboard/evaluation?from=${from}&to=${to}`,
      }),
      providesTags: ["Evaluation"],
    }),
  }),
});

export const { useGetEvaluationQuery } = evaluationApi;
