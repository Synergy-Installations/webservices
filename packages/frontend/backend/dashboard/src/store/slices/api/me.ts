import type { KnownFeatures } from "../../../platform/features";
import { api } from "./api";
import type {
  ContentAccessShape,
  ContentCapabilities,
  DashboardRole,
  SubmitAccessShape,
  SubmitContentKind,
} from "../../../auth/access";
import {
  canManageContentAccess,
  canManageOffers,
  canManageOrder,
  orderRole,
  type OrderRole,
  canManageSubmitMembers,
  canRelease,
  canSearchUsers,
  canSeePrices,
  contentCapabilitiesFor,
  deriveAccess,
  getSubmitUpdateRights,
  hasAnyRight,
  LEGACY_MEMBER_WRITE_RIGHTS,
  memberRightsFor,
} from "../../../auth/access";

const NO_CAPABILITIES: ContentCapabilities = {
  read: false,
  messages: false,
  documents: false,
  edit: false,
  assignRights: false,
};

export interface MeData {
  /** Clerk user id. */
  userId: string;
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
  /** Functions that are on and the user may know about; see useFeatures. */
  features?: KnownFeatures;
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
  // Same context the API routes build, so the UI can ask the same rules.
  const ctx = me
    ? deriveAccess({
        userId: me.userId,
        dbUserId: me.dbUserId,
        accessRights: me.accessRights,
        montageTeamId: me.montageTeam?._id ?? null,
      })
    : null;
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
    /** Sees offers, prices and what things cost. */
    canSeePrices: !!ctx && canSeePrices(ctx),
    /** May write offers, prices, partners and articles. */
    canManageOffers: !!ctx && canManageOffers(ctx),
    /** May release an offer, document or invoice. */
    canRelease: !!ctx && canRelease(ctx),
    /** May look up other users by name or e-mail (the office). */
    canSearchUsers: !!ctx && canSearchUsers(ctx),
    /** May change the members of this Submit and their rights. */
    canManageSubmitMembers: (
      submit: Pick<SubmitAccessShape, "members"> | null | undefined
    ) => !!ctx && !!submit && canManageSubmitMembers(ctx, submit),
    /**
     * May change the answers and the title of this Submit: admins, members
     * with "Schreiben" and the customer who sent it (`isOwner`).
     */
    canEditSubmit: (
      submit: SubmitAccessShape | null | undefined,
      isOwner: boolean
    ) =>
      !!ctx && !!submit && getSubmitUpdateRights(ctx, submit, isOwner).content,
    /** Office, Monteur, customer or somebody else in this Anfrage. */
    orderRole: (isCustomer: boolean): OrderRole =>
      ctx ? orderRole(ctx, isCustomer) : "guest",
    /**
     * May write the material list, papers and order of the steps, check extra
     * work and put the closing folder together.
     */
    canManageOrder: (submit: SubmitAccessShape | null | undefined) =>
      !!ctx && !!submit && canManageOrder(ctx, submit),
    /** May change visibility and members of a step, chat or vault. */
    canManageContentAccess: (
      content: ContentAccessShape | null | undefined,
      kind: SubmitContentKind
    ) => !!ctx && canManageContentAccess(ctx, content, kind),
    /**
     * What the user may do in a step, chat or vault: write, upload, edit
     * (see contentCapabilitiesFor). For public parts the dashboard assumes
     * the user may write in the Anfrage, unless they are a member of it
     * without "Schreiben" — the server decides.
     */
    contentCapabilities: (
      content: ContentAccessShape | null | undefined,
      kind: SubmitContentKind,
      submit?: Pick<SubmitAccessShape, "members"> | null
    ): ContentCapabilities => {
      if (!ctx) return NO_CAPABILITIES;
      const submitRights = memberRightsFor(submit?.members, ctx);
      const mayWriteSubmit = submitRights.length
        ? submitRights.includes("write") ||
          LEGACY_MEMBER_WRITE_RIGHTS[kind].some((right) =>
            submitRights.includes(right)
          )
        : true;
      return contentCapabilitiesFor(ctx, content, kind, mayWriteSubmit);
    },
  };
}
