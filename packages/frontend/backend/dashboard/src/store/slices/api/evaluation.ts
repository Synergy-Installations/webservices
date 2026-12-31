import type { EvaluationComparison } from "../../../closing/evaluationCompare";
import type {
  EvaluationRange,
  EvaluationSection,
} from "../../../closing/evaluationRows";
import { api } from "./api";

/** „Auswertung“, for who manages Angebote und Preise. */
export const evaluationApi = api.injectEndpoints({
  endpoints: (build) => ({
    getEvaluation: build.query<
      { success: boolean; data: EvaluationSection[] },
      EvaluationRange & { compare: EvaluationComparison }
    >({
      extraOptions: { maxRetries: 1 },
      query: ({ from, to, compare }) => ({
        url: `dashboard/evaluation?from=${from}&to=${to}&compare=${compare}`,
      }),
      providesTags: ["Evaluation"],
    }),
  }),
});

export const { useGetEvaluationQuery } = evaluationApi;
