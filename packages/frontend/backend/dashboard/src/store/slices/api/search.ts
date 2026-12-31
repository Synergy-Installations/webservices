import type { SearchAnswer, SearchKind } from "../../../daily/search";
import { api } from "./api";

export const searchApi = api.injectEndpoints({
  endpoints: (build) => ({
    search: build.query<
      { success: boolean; data: SearchAnswer },
      { query: string; kind?: SearchKind }
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ query, kind }) => ({
        url: "dashboard/search",
        params: { q: query, ...(kind ? { kind } : {}) },
      }),
      // What is found goes stale quickly, and may be about a customer.
      keepUnusedDataFor: 20,
      providesTags: ["Search"],
    }),
  }),
});

export const { useSearchQuery } = searchApi;
