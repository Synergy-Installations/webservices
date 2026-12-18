import { api } from "./api";

/** One person in the member lists of an Anfrage (see …/submits/[id]/members). */
export interface SubmitMemberUser {
  _id: string;
  firstName: string | null;
  lastName: string | null;
  /** Only for the office and the participants. */
  emailAddress?: string | null;
  /** False: invited, has not signed up yet. */
  hasAccount: boolean;
  /** Member of the Anfrage itself; only they and the customer get steps. */
  isProjectMember?: boolean;
  /** The customer who sent the Anfrage. */
  isCustomer?: boolean;
  /** The company the Anfrage went to (SYNERGIE Montagen). */
  isAssignedCompany?: boolean;
  /** Only for those who manage the members, and only without an account. */
  invitation?: { lastSentAt: string | null };
}

export interface SubmitMembersResponse {
  success: boolean;
  data: { users: SubmitMemberUser[] };
}

export interface InvitationResult {
  success: boolean;
  data?: {
    status: "invited" | "added" | "already-member" | "removed";
    userUid: string;
    mailSent: boolean;
    /** Ready to show, in German. */
    message: string;
  };
  error?: string;
}

/** German error text of a failed invitation request. */
export function invitationErrorMessage(error: unknown): string {
  const data = (error as { data?: { error?: unknown } } | undefined)?.data;
  return typeof data?.error === "string" && data.error
    ? data.error
    : "Das hat nicht geklappt. Bitte später noch einmal versuchen.";
}

export const membersApi = api.injectEndpoints({
  endpoints: (build) => ({
    getSubmitMembers: build.query<SubmitMembersResponse, string>({
      query: (submitId) => `dashboard/submits/${submitId}/members`,
      providesTags: (_result, _error, submitId) => [
        { type: "Submits", id: submitId },
      ],
    }),
    inviteToSubmit: build.mutation<
      InvitationResult,
      {
        submitId: string;
        emailAddress: string;
        name?: string;
        rights: string[];
      }
    >({
      query: ({ submitId, ...body }) => ({
        url: `dashboard/submits/${submitId}/invitations`,
        method: "POST",
        body,
      }),
      // A refused invitation must not be sent again automatically.
      extraOptions: { maxRetries: 0 },
      invalidatesTags: (_result, _error, { submitId }) => [
        { type: "Submits", id: submitId },
      ],
    }),
    resendInvitation: build.mutation<
      InvitationResult,
      { submitId: string; userUid: string }
    >({
      query: ({ submitId, userUid }) => ({
        url: `dashboard/submits/${submitId}/invitations/${userUid}`,
        method: "POST",
      }),
      extraOptions: { maxRetries: 0 },
      invalidatesTags: (_result, _error, { submitId }) => [
        { type: "Submits", id: submitId },
      ],
    }),
    removeInvitation: build.mutation<
      InvitationResult,
      { submitId: string; userUid: string }
    >({
      query: ({ submitId, userUid }) => ({
        url: `dashboard/submits/${submitId}/invitations/${userUid}`,
        method: "DELETE",
      }),
      extraOptions: { maxRetries: 0 },
      invalidatesTags: (_result, _error, { submitId }) => [
        { type: "Submits", id: submitId },
      ],
    }),
  }),
});

export const {
  useGetSubmitMembersQuery,
  useInviteToSubmitMutation,
  useResendInvitationMutation,
  useRemoveInvitationMutation,
} = membersApi;
