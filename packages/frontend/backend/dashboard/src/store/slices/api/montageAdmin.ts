import { api } from "./api";

export interface TeamApplication {
  _id: string;
  userId: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  memberCount?: number;
  note?: string;
  /** Components the team can install (funnel option uids). */
  capabilities?: string[];
  status: "pending" | "approved" | "rejected";
  teamId?: string | null;
  reviewedAt?: string | null;
  reviewNote?: string | null;
  createdAt: string;
}

export interface AdminUser {
  _id: string;
  firstName: string | null;
  lastName: string | null;
  emailAddress: string;
  accessRights: string[];
  montageTeamId: string | null;
  /** „Eigene Rollen“; null: rights set by hand. */
  roleId?: string | null;
  createdUserAuthId?: string | null;
  createdAt?: string;
}

export interface AdminUsersQuery {
  search?: string;
  teamId?: string;
  scope?: "all" | "privileged";
  sort?: "newest" | "name";
  limit?: number;
}

export interface CalendarSyncStatus {
  teamId: string;
  teamName?: string;
  feedUrl: string;
  externalCalendarUrl: string | null;
  externalAllDayOnly: boolean;
  externalSyncedAt: string | null;
  externalSyncError: string | null;
  externalSyncConflicts: string[];
  syncError?: string | null;
}

type CalendarSyncResponse = {
  success: boolean;
  data: CalendarSyncStatus;
  error?: string;
};

export type ApproveBody =
  | { mode: "new"; name: string; color: string; activate: boolean }
  | { mode: "existing"; teamId: string };

export const montageAdminApi = api.injectEndpoints({
  endpoints: (build) => ({
    /* ---- Montageteam applications ---- */
    applyAsTeam: build.mutation<
      { success: boolean; data: TeamApplication },
      {
        companyName: string;
        contactName: string;
        email: string;
        phone: string;
        memberCount?: number;
        note?: string;
        capabilities: string[];
      }
    >({
      // Errors here are answers (403/409…), not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/montage/applications",
        method: "POST",
        body,
      }),
      invalidatesTags: [
        { type: "Me", id: "SELF" },
        { type: "TeamApplications", id: "LIST" },
      ],
    }),
    getApplications: build.query<
      { success: boolean; data: TeamApplication[] },
      { status?: "pending" | "approved" | "rejected" } | void
    >({
      // Errors here are answers (403/409…), not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: (arg) => ({
        url: "dashboard/montage/applications",
        params: arg?.status ? { status: arg.status } : undefined,
      }),
      providesTags: [{ type: "TeamApplications", id: "LIST" }],
    }),
    approveApplication: build.mutation<
      { success: boolean; data: { teamId: string } },
      { id: string } & ApproveBody
    >({
      // Errors here are answers (403/409…), not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: ({ id, ...body }) => ({
        url: `dashboard/montage/applications/${id}/approve`,
        method: "POST",
        body,
      }),
      invalidatesTags: [
        { type: "TeamApplications", id: "LIST" },
        { type: "MontageUsers", id: "LIST" },
        { type: "Teams", id: "LIST" },
        { type: "Calendar", id: "LIST" },
        { type: "Me", id: "SELF" },
      ],
    }),
    rejectApplication: build.mutation<
      { success: boolean },
      { id: string; reviewNote?: string }
    >({
      // Errors here are answers (403/409…), not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: ({ id, ...body }) => ({
        url: `dashboard/montage/applications/${id}/reject`,
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "TeamApplications", id: "LIST" }],
    }),

    /* ---- Users: rights + team membership ---- */
    getAdminUsers: build.query<
      { success: boolean; hasMore?: boolean; data: AdminUser[] },
      AdminUsersQuery | void
    >({
      // Errors here are answers (403/409…), not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: (arg) => ({
        url: "dashboard/admin/users",
        params: {
          ...(arg?.search ? { search: arg.search } : {}),
          ...(arg?.teamId ? { teamId: arg.teamId } : {}),
          ...(arg?.scope ? { scope: arg.scope } : {}),
          ...(arg?.sort ? { sort: arg.sort } : {}),
          ...(arg?.limit ? { limit: arg.limit } : {}),
        },
      }),
      providesTags: [{ type: "MontageUsers", id: "LIST" }],
    }),
    updateAdminUser: build.mutation<
      { success: boolean; data: AdminUser },
      {
        id: string;
        accessRights?: string[];
        montageTeamId?: string | null;
        roleId?: string | null;
      }
    >({
      // Errors here are answers (403/409…), not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: ({ id, ...body }) => ({
        url: `dashboard/admin/users/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: [
        { type: "MontageUsers", id: "LIST" },
        { type: "Calendar", id: "LIST" },
        { type: "Me", id: "SELF" },
      ],
    }),

    /* ---- External calendars (ICS export / import) ---- */
    getCalendarSync: build.query<CalendarSyncResponse, string>({
      // Errors here are answers (403/409…), not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: (teamId) => ({
        url: `dashboard/montage/teams/${teamId}/calendar-sync`,
      }),
      providesTags: (_r, _e, teamId) => [{ type: "CalendarSync", id: teamId }],
    }),
    updateCalendarSync: build.mutation<
      CalendarSyncResponse,
      {
        teamId: string;
        externalCalendarUrl?: string;
        externalAllDayOnly?: boolean;
      }
    >({
      // Errors here are answers (403/409…), not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: ({ teamId, ...body }) => ({
        url: `dashboard/montage/teams/${teamId}/calendar-sync`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_r, _e, arg) => [
        { type: "CalendarSync", id: arg.teamId },
        { type: "Calendar", id: "LIST" },
      ],
    }),
    calendarSyncAction: build.mutation<
      CalendarSyncResponse,
      { teamId: string; action: "sync" | "rotate" }
    >({
      // Errors here are answers (403/409…), not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: ({ teamId, action }) => ({
        url: `dashboard/montage/teams/${teamId}/calendar-sync`,
        method: "POST",
        body: { action },
      }),
      invalidatesTags: (_r, _e, arg) => [
        { type: "CalendarSync", id: arg.teamId },
        { type: "Calendar", id: "LIST" },
      ],
    }),
  }),
});

export const {
  useGetCalendarSyncQuery,
  useUpdateCalendarSyncMutation,
  useCalendarSyncActionMutation,
  useApplyAsTeamMutation,
  useGetApplicationsQuery,
  useApproveApplicationMutation,
  useRejectApplicationMutation,
  useGetAdminUsersQuery,
  useUpdateAdminUserMutation,
} = montageAdminApi;
