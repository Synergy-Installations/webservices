import type { WaitingEntry } from "../../../daily/waiting";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export interface QuietProjects {
  total: number;
  projects: { key: string; title: string; text: string; path: string }[];
}

export const todayApi = api.injectEndpoints({
  endpoints: (build) => ({
    getWaiting: build.query<Answer<{ waiting: WaitingEntry[] }>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/today" }),
      // Whatever is decided somewhere may take an entry away.
      providesTags: ["Today", "Offers", "Invoices", "Calendar"],
    }),
    getQuietProjects: build.query<Answer<QuietProjects>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/today/quiet" }),
      providesTags: ["Today"],
    }),
  }),
});

export const { useGetWaitingQuery, useGetQuietProjectsQuery } = todayApi;
