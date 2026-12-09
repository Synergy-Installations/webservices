import { api } from "./api";
import type { DashboardRole } from "../../../auth/access";
import { hasAnyRight } from "../../../auth/access";

export interface MeData {
  dbUserId: string;
  role: DashboardRole;
  isAdmin: boolean;
  isMontageAdmin: boolean;
  accessRights: string[];
  montageTeam: {
    _id: string;
    name: string;
    color: string;
    active: boolean;
    capabilities?: string[];
  } | null;
  application: {
    _id: string;
    companyName: string;
    status: "pending" | "approved" | "rejected";
    createdAt: string;
    reviewedAt?: string | null;
    reviewNote?: string | null;
    capabilities?: string[];
  } | null;
}

type MeResponse = { success: boolean; data: MeData };

export const meApi = api.injectEndpoints({
  endpoints: (build) => ({
    getMe: build.query<MeResponse, void>({
      // Errors here are answers (403/409…), not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: () => ({ url: "dashboard/me" }),
      providesTags: [{ type: "Me", id: "SELF" }],
    }),
  }),
});

export const { useGetMeQuery } = meApi;

/**
 * Convenience hook for UI gating. Mirrors the server-side rules — purely
 * cosmetic, the API routes enforce the real permissions.
 */
export function useAccess() {
  const { data, isLoading, isFetching, refetch } = useGetMeQuery();
  const me = data?.data;
  const rights = me?.accessRights ?? [];
  return {
    me,
    isLoading,
    isFetching,
    refetch,
    role: me?.role ?? "customer",
    isAdmin: !!me?.isAdmin,
    isMontageAdmin: !!me?.isMontageAdmin,
    isMonteur: me?.role === "monteur",
    canViewMontageCalendar: me?.role === "admin" || me?.role === "monteur",
    hasRight: (...wanted: string[]) => hasAnyRight(rights, wanted),
  };
}
