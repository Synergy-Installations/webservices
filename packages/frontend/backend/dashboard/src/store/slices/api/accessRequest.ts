import { api } from "./api";
import type {
  AccessDecision,
  AccessRequestListItem,
  OwnAccessRequestResponse,
} from "../../../auth/accessRequests";

export type {
  AccessDecision,
  AccessRequestListItem,
  OwnAccessRequestResponse,
} from "../../../auth/accessRequests";

type Envelope<T> = { success: boolean; data: T; error?: string };

/**
 * "Zugriff beantragen" (the person asking) and the open requests on the
 * dashboard (who decides). Errors are answers here (403, 409, 429), so
 * requests that change something are never repeated.
 */
export const accessRequestApi = api.injectEndpoints({
  endpoints: (build) => ({
    getOwnAccessRequest: build.query<
      Envelope<OwnAccessRequestResponse>,
      string
    >({
      query: (submitId) => `dashboard/submits/${submitId}/access-request`,
      providesTags: (_result, _error, submitId) => [
        { type: "AccessRequests", id: `OWN-${submitId}` },
      ],
    }),
    requestAccess: build.mutation<
      Envelope<OwnAccessRequestResponse>,
      { submitId: string; message?: string }
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ submitId, message }) => ({
        url: `dashboard/submits/${submitId}/access-request`,
        method: "POST",
        body: { message },
      }),
      invalidatesTags: (_result, _error, { submitId }) => [
        { type: "AccessRequests", id: `OWN-${submitId}` },
      ],
    }),
    getAccessRequests: build.query<Envelope<AccessRequestListItem[]>, void>({
      query: () => "dashboard/access-requests",
      providesTags: [{ type: "AccessRequests", id: "LIST" }],
    }),
    decideAccessRequest: build.mutation<
      Envelope<{ status: string; message: string; mailSent?: boolean }>,
      { requestId: string; submitId: string; decision: AccessDecision }
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ requestId, decision }) => ({
        url: `dashboard/access-requests/${requestId}`,
        method: "POST",
        body: { decision },
      }),
      // A confirmed person is a new member of the Anfrage.
      invalidatesTags: (_result, _error, { submitId }) => [
        { type: "AccessRequests", id: "LIST" },
        { type: "Submits", id: submitId },
      ],
    }),
  }),
});

export const {
  useGetOwnAccessRequestQuery,
  useRequestAccessMutation,
  useGetAccessRequestsQuery,
  useDecideAccessRequestMutation,
} = accessRequestApi;
