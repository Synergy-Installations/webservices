import type { LegalInput } from "../../../companies/legal";
import type { LegalOverview, LegalPage } from "../../../companies/legalStore";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

const OPERATOR = "dashboard/operator/legal";
const once = { maxRetries: 0 };

/** „Rechtliches“: what the operator publishes and a company says yes to. */
export const legalApi = api.injectEndpoints({
  endpoints: (build) => ({
    getLegalPage: build.query<Answer<LegalPage>, void>({
      query: () => ({ url: "dashboard/settings/legal" }),
      providesTags: ["LegalTexts"],
    }),
    acceptLegalTexts: build.mutation<Answer<LegalPage>, string[]>({
      extraOptions: once,
      query: (textIds) => ({
        url: "dashboard/settings/legal",
        method: "POST",
        body: { textIds },
      }),
      invalidatesTags: ["LegalTexts", { type: "Me", id: "SELF" }],
    }),
    getLegalOverview: build.query<Answer<LegalOverview>, void>({
      query: () => ({ url: OPERATOR }),
      providesTags: ["LegalTexts"],
    }),
    publishLegalText: build.mutation<Answer<LegalOverview>, LegalInput>({
      extraOptions: once,
      query: (body) => ({ url: OPERATOR, method: "POST", body }),
      invalidatesTags: ["LegalTexts", "Subscriptions"],
    }),
    removeLegalText: build.mutation<Answer<LegalOverview>, string>({
      extraOptions: once,
      query: (id) => ({ url: `${OPERATOR}/${id}`, method: "DELETE" }),
      invalidatesTags: ["LegalTexts", "Subscriptions"],
    }),
  }),
});

export const {
  useGetLegalPageQuery,
  useAcceptLegalTextsMutation,
  useGetLegalOverviewQuery,
  usePublishLegalTextMutation,
  useRemoveLegalTextMutation,
} = legalApi;
