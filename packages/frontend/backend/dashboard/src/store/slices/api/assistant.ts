import type {
  AssistantKeeping,
  KeepRule,
  SubmitKeeping,
} from "../../../assistant/keeping";
import type {
  OfficeChat,
  OfficeChatEntry,
} from "../../../assistant/officeReads";
import type {
  ChatList,
  NamedEntry,
  ReadChat,
} from "../../../assistant/pastChats";
import type { AssistantStatus } from "../../../assistant/dashboard/roles";
import type { WaitingFiles } from "../../../assistant/dashboard/uploads";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };
/** With the name of the person. */
type Named<T> = T & { name: string };
/** `confirmed`: what the question with status 409 has counted. */
type Confirmed<T> = T & { confirmed?: number };

/** Around the conversation; the conversation itself is no RTK query. */
/** Loaded again with all files, or alone when one has arrived. */
export const WAITING_FILES = { type: "Assets", id: "ASSISTANT" } as const;

const KEEPING = { type: "Settings", id: "ASSISTANT_KEEPING" } as const;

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

    /** „Frühere Gespräche“: a page of the own ones. */
    getPastChats: build.query<
      Answer<ChatList<NamedEntry>>,
      { submitId: string | null; search: string; before: string | null }
    >({
      extraOptions: { maxRetries: 1 },
      query: ({ submitId, search, before }) => ({
        url: "dashboard/assistant/chats",
        params: {
          ...(submitId ? { submitId } : {}),
          ...(search ? { search } : {}),
          ...(before ? { before } : {}),
        },
      }),
      providesTags: ["AssistantChats"],
    }),
    getPastChat: build.query<Answer<ReadChat>, string>({
      extraOptions: { maxRetries: 1 },
      query: (chatId) => ({ url: `dashboard/assistant/chats/${chatId}` }),
      // Somebody may have gone on with it in the meantime.
      keepUnusedDataFor: 0,
    }),
    renamePastChat: build.mutation<
      Answer<{ title: string }>,
      { chatId: string; title: string }
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ chatId, title }) => ({
        url: `dashboard/assistant/chats/${chatId}`,
        method: "PATCH",
        body: { title },
      }),
      invalidatesTags: ["AssistantChats"],
    }),
    /** „Weiterführen“; answers with where it goes on. */
    resumePastChat: build.mutation<Answer<{ submitId: string | null }>, string>(
      {
        extraOptions: { maxRetries: 0 },
        query: (chatId) => ({
          url: `dashboard/assistant/chats/${chatId}`,
          method: "POST",
          body: {},
        }),
        invalidatesTags: ["AssistantChats"],
      }
    ),
    deletePastChat: build.mutation<unknown, string>({
      extraOptions: { maxRetries: 0 },
      query: (chatId) => ({
        url: `dashboard/assistant/chats/${chatId}`,
        method: "DELETE",
      }),
      invalidatesTags: ["AssistantChats"],
    }),

    /** How long the company keeps conversations. Admins only. */
    getKeeping: build.query<Answer<AssistantKeeping>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/settings/assistant-keeping" }),
      providesTags: [KEEPING],
    }),
    saveKeeping: build.mutation<
      Answer<AssistantKeeping>,
      Confirmed<AssistantKeeping>
    >({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/settings/assistant-keeping",
        method: "PUT",
        body,
      }),
      invalidatesTags: [KEEPING, "AssistantChats"],
    }),
    /** The exception of an Anfrage. */
    getSubmitKeeping: build.query<Answer<SubmitKeeping>, string>({
      extraOptions: { maxRetries: 1 },
      query: (submitId) => ({
        url: `dashboard/submits/${submitId}/assistant-keeping`,
      }),
      providesTags: [KEEPING],
    }),
    saveSubmitKeeping: build.mutation<
      Answer<SubmitKeeping>,
      Confirmed<{ submitId: string; own: KeepRule | null }>
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ submitId, ...body }) => ({
        url: `dashboard/submits/${submitId}/assistant-keeping`,
        method: "PUT",
        body,
      }),
      invalidatesTags: [KEEPING, "AssistantChats"],
    }),

    /** Conversations about an Anfrage the office may read. */
    getOfficeChats: build.query<Answer<Named<OfficeChatEntry>[]>, string>({
      extraOptions: { maxRetries: 1 },
      query: (submitId) => ({
        url: `dashboard/submits/${submitId}/assistant-chats`,
      }),
    }),
    /** Each time it is opened it goes into the Änderungsprotokoll. */
    getOfficeChat: build.query<
      Answer<Named<OfficeChat>>,
      { submitId: string; chatId: string }
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ submitId, chatId }) => ({
        url: `dashboard/submits/${submitId}/assistant-chats/${chatId}`,
      }),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const {
  useGetAssistantStatusQuery,
  useGetWaitingFilesQuery,
  useDiscardWaitingFileMutation,
  useGetPastChatsQuery,
  useGetPastChatQuery,
  useRenamePastChatMutation,
  useResumePastChatMutation,
  useDeletePastChatMutation,
  useGetKeepingQuery,
  useSaveKeepingMutation,
  useGetSubmitKeepingQuery,
  useSaveSubmitKeepingMutation,
  useGetOfficeChatsQuery,
  useGetOfficeChatQuery,
} = assistantApi;
