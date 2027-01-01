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
      {
        success: boolean;
        data: EvaluationSection[];
        /** To choose from; missing with fewer than two. */
        services?: { key: string; name: string }[];
      },
      EvaluationRange & { compare: EvaluationComparison; service?: string }
    >({
      extraOptions: { maxRetries: 1 },
      query: ({ from, to, compare, service }) => ({
        url: `dashboard/evaluation?from=${from}&to=${to}&compare=${compare}${
          service ? `&service=${encodeURIComponent(service)}` : ""
        }`,
      }),
      providesTags: ["Evaluation"],
    }),
  }),
});

export const { useGetEvaluationQuery } = evaluationApi;
