import type {
  HelpInboxEntry,
  HelpInput,
  HelpRequestView,
  NewsInput,
  NewsView,
} from "../../../companies/helpRules";
import type {
  SupportDays,
  SupportGrant,
  SupportLevel,
} from "../../../companies/supportRules";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export interface HelpRequestsPage {
  requests: HelpRequestView[];
  /** An admin may let SYNERGIE in, and nobody did so far. */
  canLetIn: boolean;
  support: SupportGrant | null;
}

const HELP = "dashboard/help";
const INBOX = "dashboard/operator/help";
const NEWS = "dashboard/operator/news";
const once = { maxRetries: 0 };
/** Text for a question, or that it is done. */
type Step = { id: string; text: string } | { id: string; isDone: true };

/** Questions to SYNERGIE, and „Was ist neu“. */
export const helpApi = api.injectEndpoints({
  endpoints: (build) => ({
    getHelpRequests: build.query<Answer<HelpRequestsPage>, void>({
      query: () => ({ url: HELP }),
      providesTags: ["HelpRequests"],
    }),
    askForHelp: build.mutation<
      Answer<HelpRequestsPage>,
      HelpInput & { support?: { days: SupportDays; level: SupportLevel } }
    >({
      extraOptions: once,
      query: (body) => ({ url: HELP, method: "POST", body }),
      invalidatesTags: (_result, _error, { support }) =>
        support ? ["HelpRequests", "SupportAccess"] : ["HelpRequests"],
    }),
    continueHelpRequest: build.mutation<Answer<HelpRequestsPage>, Step>({
      extraOptions: once,
      query: ({ id, ...body }) => ({
        url: `${HELP}/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["HelpRequests"],
    }),
    getHelpInbox: build.query<Answer<HelpInboxEntry[]>, void>({
      query: () => ({ url: INBOX }),
      providesTags: ["HelpRequests"],
    }),
    answerHelpRequest: build.mutation<Answer<HelpInboxEntry[]>, Step>({
      extraOptions: once,
      query: ({ id, ...body }) => ({
        url: `${INBOX}/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["HelpRequests"],
    }),
    getNews: build.query<Answer<NewsView[]>, void>({
      query: () => ({ url: "dashboard/news" }),
      providesTags: ["News"],
    }),
    getAllNews: build.query<Answer<NewsView[]>, void>({
      query: () => ({ url: NEWS }),
      providesTags: ["News"],
    }),
    saveNews: build.mutation<
      Answer<NewsView[]>,
      { id: string | null; input: NewsInput }
    >({
      extraOptions: once,
      query: ({ id, input }) => ({
        url: id ? `${NEWS}/${id}` : NEWS,
        method: id ? "PUT" : "POST",
        body: input,
      }),
      invalidatesTags: ["News"],
    }),
    deleteNews: build.mutation<Answer<NewsView[]>, string>({
      extraOptions: once,
      query: (id) => ({ url: `${NEWS}/${id}`, method: "DELETE" }),
      invalidatesTags: ["News"],
    }),
  }),
});

export const {
  useGetHelpRequestsQuery,
  useAskForHelpMutation,
  useContinueHelpRequestMutation,
  useGetHelpInboxQuery,
  useAnswerHelpRequestMutation,
  useGetNewsQuery,
  useGetAllNewsQuery,
  useSaveNewsMutation,
  useDeleteNewsMutation,
} = helpApi;
