import type { AssistantStatus } from "../../../assistant/dashboard/roles";
import { api } from "./api";

/** Around the conversation; the conversation itself is no RTK query. */
export const assistantApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Null: outside of an Anfrage. */
    getAssistantStatus: build.query<
      { success: boolean; data: AssistantStatus },
      string | null
    >({
      extraOptions: { maxRetries: 1 },
      query: (submitId) => ({
        url: "dashboard/assistant/status",
        params: submitId ? { submitId } : undefined,
      }),
      providesTags: [{ type: "Settings", id: "FEATURES" }],
    }),
  }),
});

export const { useGetAssistantStatusQuery } = assistantApi;
