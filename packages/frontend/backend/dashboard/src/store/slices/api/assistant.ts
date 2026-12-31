import type { AssistantStatus } from "../../../assistant/dashboard/roles";
import type { WaitingFiles } from "../../../assistant/dashboard/uploads";
import { api } from "./api";

/** Around the conversation; the conversation itself is no RTK query. */
/** Loaded again with all files, or alone when one has arrived. */
export const WAITING_FILES = { type: "Assets", id: "ASSISTANT" } as const;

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
    /** Files given to the assistant that lie nowhere yet; only the own ones. */
    getWaitingFiles: build.query<
      { success: boolean; data: WaitingFiles },
      string
    >({
      extraOptions: { maxRetries: 1 },
      query: (submitId) => ({
        url: "dashboard/assistant/files",
        params: { submitId },
      }),
      providesTags: [WAITING_FILES],
    }),
    discardWaitingFile: build.mutation<
      unknown,
      { submitId: string; id: string }
    >({
      extraOptions: { maxRetries: 1 },
      query: ({ submitId, id }) => ({
        url: "dashboard/assistant/files",
        method: "DELETE",
        params: { submitId },
        body: { id },
      }),
      invalidatesTags: [WAITING_FILES],
    }),
  }),
});

export const {
  useGetAssistantStatusQuery,
  useGetWaitingFilesQuery,
  useDiscardWaitingFileMutation,
} = assistantApi;
