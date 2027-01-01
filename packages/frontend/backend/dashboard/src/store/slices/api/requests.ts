import type { ToldCount } from "../../../requests/requestNotices";
import type { CustomerProgress } from "../../../portal/customerProgress";
import type { WaitingProject } from "../../../requests/overview";
import type { RequestCount, RequestInput } from "../../../requests/request";
import type {
  AskedRequest,
  OfficeRequest,
} from "../../../requests/requestView";
import type { RequestSuggestion } from "../../../requests/suggestions";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export type RequestsOfProject =
  | { isOffice: false; hasPhotoCheck: boolean; requests: AskedRequest[] }
  | {
      isOffice: true;
      hasPhotoCheck: boolean;
      mayManage: boolean;
      /** A day can be reserved with the answer. */
      mayReserve: boolean;
      daysToAnswer: number;
      count: RequestCount;
      requests: OfficeRequest[];
      /** After asking: how many were told. */
      told?: ToldCount;
    };

export interface RequestPlace {
  submitId: string;
  requestId: string;
}
export type RequestChange =
  | { action: "accept" | "withdraw" | "remind" }
  | { action: "again"; reason: string; dueDate: string | null }
  | { action: "deadline"; dueDate: string | null };

const of = ({ submitId, requestId }: RequestPlace) =>
  `dashboard/submits/${submitId}/requests/${requestId}`;
const once = { maxRetries: 0 };

/** „Fehlendes anfordern“: what is still needed, from whom and until when. */
export const requestsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getRequests: build.query<Answer<RequestsOfProject>, string>({
      query: (submitId) => ({ url: `dashboard/submits/${submitId}/requests` }),
      providesTags: ["Requests"],
    }),
    getRequestSuggestions: build.query<
      Answer<{ suggestions: RequestSuggestion[] }>,
      string
    >({
      query: (submitId) => ({
        url: `dashboard/submits/${submitId}/requests/suggestions`,
      }),
      providesTags: ["Requests", "Submits"],
    }),
    getCustomerProgress: build.query<Answer<CustomerProgress>, string>({
      query: (submitId) => ({ url: `dashboard/submits/${submitId}/progress` }),
      providesTags: [
        "Requests",
        "Submits",
        "Steps",
        "Offers",
        "ExtraServices",
        "UnreadMessages",
        "Bookings",
        "Vaults",
        "Chats",
      ],
    }),
    askFor: build.mutation<
      Answer<RequestsOfProject>,
      { submitId: string; requests: Partial<RequestInput>[] }
    >({
      extraOptions: once,
      query: ({ submitId, requests }) => ({
        url: `dashboard/submits/${submitId}/requests`,
        method: "POST",
        body: { requests },
      }),
      invalidatesTags: (_result, error) => (error ? [] : ["Requests", "Today"]),
    }),
    changeRequest: build.mutation<
      Answer<RequestsOfProject>,
      RequestPlace & { revision: number; change: RequestChange }
    >({
      extraOptions: once,
      query: ({ revision, change, ...place }) => ({
        url: of(place),
        method: "PATCH",
        body: { ...change, revision },
      }),
      invalidatesTags: ["Requests", "Today", "Vaults", "Assets"],
    }),
    addRequestFile: build.mutation<
      Answer<RequestsOfProject>,
      RequestPlace & {
        file: { name: string; filePath: string; size: number; type: string };
      }
    >({
      query: ({ file, ...place }) => ({
        url: `${of(place)}/files`,
        method: "POST",
        body: { file },
      }),
      invalidatesTags: ["Requests"],
    }),
    dropRequestFile: build.mutation<
      Answer<RequestsOfProject>,
      RequestPlace & { filePath: string }
    >({
      query: ({ filePath, ...place }) => ({
        url: `${of(place)}/files`,
        method: "DELETE",
        body: { filePath },
      }),
      invalidatesTags: ["Requests"],
    }),
    checkRequestPhoto: build.mutation<
      Answer<{ hint: { isFine: boolean; text: string } | null }>,
      RequestPlace & { filePath: string; picture: string }
    >({
      extraOptions: once,
      query: ({ filePath, picture, ...place }) => ({
        url: `${of(place)}/check`,
        method: "POST",
        body: { filePath, picture },
      }),
      invalidatesTags: ["Requests"],
    }),
    answerRequest: build.mutation<
      Answer<RequestsOfProject>,
      RequestPlace & { answer: { text?: string; files?: string[] } }
    >({
      query: ({ answer, ...place }) => ({
        url: `${of(place)}/answer`,
        method: "POST",
        body: answer,
      }),
      invalidatesTags: ["Requests", "Today", "Vaults", "Assets", "Bookings"],
    }),
    getWaitingProjects: build.query<
      Answer<{ projects: WaitingProject[] }>,
      void
    >({
      query: () => ({ url: "dashboard/requests" }),
      providesTags: ["Requests"],
    }),
    remindProjects: build.mutation<
      Answer<{ projects: number; people: number; failed: number }>,
      string[]
    >({
      extraOptions: once,
      query: (submitIds) => ({
        url: "dashboard/requests/remind",
        method: "POST",
        body: { submitIds },
      }),
      invalidatesTags: ["Requests"],
    }),
  }),
});

export const {
  useGetRequestsQuery,
  useGetRequestSuggestionsQuery,
  useGetCustomerProgressQuery,
  useAskForMutation,
  useChangeRequestMutation,
  useAddRequestFileMutation,
  useDropRequestFileMutation,
  useCheckRequestPhotoMutation,
  useAnswerRequestMutation,
  useGetWaitingProjectsQuery,
  useRemindProjectsMutation,
} = requestsApi;
