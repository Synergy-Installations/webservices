import { createContext, useContext } from "react";
import type { ListSetup } from "../../../builder/lists";
import type { CompanyLook } from "../../../companies/look";
import type { SupportGrant } from "../../../companies/supportRules";
import type { CompanySummary } from "../../../platform/companyRules";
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
  canCreateSteps,
  canEditManualEntry,
  canManageContacts,
  canManageContentAccess,
  canManageOffers,
  canManageOrder,
  orderRole,
  type OrderRole,
  canManageSubmitMembers,
  canViewMontageCalendar,
  canRelease,
  canSearchUsers,
  canSeeContacts,
  canSeePrices,
  contentCapabilitiesFor,
  deriveAccess,
  getSubmitUpdateRights,
  hasAnyRight,
  LEGACY_MEMBER_WRITE_RIGHTS,
  mayWriteInSubmit,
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
  /** Does jobs for other companies, or was offered one. */
  hasJobs?: true;
  /**
   * Chosen in „Persönliche Einstellungen“, else the one of their company.
   * Missing for guests and customers without a choice: the address decides.
   * Not in the answer about a project.
   */
  language?: "de" | "en";
  /** Works on site without a team, see `AccessContext.worksHere`. */
  worksHere?: true;
  accessRights: string[];
  /** The company this answer is about: rights, team and functions. */
  company: CompanySummary;
  /** Its logo and colours. Not in the answer about a project. */
  look?: CompanyLook;
  /** Let in for help, for as long as it says; not a member. */
  support?: SupportGrant;
  /**
   * Every company the person belongs to, the operator first; at the end
   * those that let them in for help. `logo`: see companies/logoAddress.ts;
   * `slug`: its address below synergie.cc, for links (platform/companyLink.ts).
   */
  companies: (CompanySummary & {
    logo?: string;
    slug?: string;
    support?: SupportGrant;
  })[];
  /** Companies where they only take part in projects. */
  guestOf?: { id: string; name: string }[];
  /**
   * Only under the address of a company, whose lists show nothing else: how
   * many projects there are at other companies, and where to see them.
   */
  elsewhere?: { count: number; url: string };
  /** The company signed up and waits for the operator; read-only until then. */
  awaitsRelease?: true;
  /** ISO: the company is to be closed, and from then on may be deleted. */
  deleteFrom?: string;
  /** The company can only read because it has no plan. */
  needsPlan?: true;
  /** Admins: there is a version of the terms to accept („Rechtliches“). */
  hasToAccept?: true;
  /** May switch between them (function on, and the address does not decide). */
  mayChooseCompany: boolean;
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
  /** How the company and the person arranged menu, tabs and start page. */
  arrangement?: Arrangement;
}

/** Null: as in the program. Empty while „Menü und Startseite“ is off. */
export interface Arrangement {
  menu: ListSetup | null;
  tabs: ListSetup | null;
  home: ListSetup | null;
  /** The start page as this person wants it. */
  ownHome: ListSetup | null;
}

type MeResponse = { success: boolean; data: MeData };

export const meApi = api.injectEndpoints({
  endpoints: (build) => ({
    getMe: build.query<MeResponse, void>({
      // Without this answer every button is missing: try a few times. Answers
      // like 403 are never repeated (retryPolicy.ts).
      extraOptions: { maxRetries: 3 },
      query: () => ({ url: "dashboard/me" }),
      providesTags: [{ type: "Me", id: "SELF" }],
    }),
    /** The same in the company a project belongs to. */
    getProjectMe: build.query<MeResponse, string>({
      extraOptions: { maxRetries: 3 },
      query: (submitId) => ({ url: `dashboard/submits/${submitId}/me` }),
      providesTags: [{ type: "Me", id: "SELF" }],
    }),
  }),
});

export const { useGetMeQuery, useGetProjectMeQuery } = meApi;

/**
 * Id of the project whose pages are shown, if it belongs to another company
 * than the one the person works in. Rights and functions are then those of
 * that company (set by ProjectCompanyGate).
 */
export const OtherCompanyProject = createContext<string | null>(null);

/** Who the person is where this part of the page is about. */
export function useMe() {
  const submitId = useContext(OtherCompanyProject);
  const own = useGetMeQuery(undefined, { skip: !!submitId });
  const there = useGetProjectMeQuery(submitId ?? "", { skip: !submitId });
  return submitId ? there : own;
}

/**
 * Convenience hook for UI gating. Mirrors the server-side rules — purely
 * cosmetic, the API routes enforce the real permissions.
 */
export function useAccess() {
  const { data, isLoading, isFetching, isError, refetch } = useMe();
  const me = data?.data;
  const rights = me?.accessRights ?? [];
  // Same context the API routes build, so the UI can ask the same rules.
  const ctx = me
    ? deriveAccess({
        userId: me.userId,
        dbUserId: me.dbUserId,
        accessRights: me.accessRights,
        montageTeamId: me.montageTeam?._id ?? null,
        worksHere: me.worksHere,
        company: me.company,
      })
    : null;
  return {
    me,
    isLoading,
    isFetching,
    /** The rights did not arrive, so buttons are missing; say so. */
    hasFailed: isError && !me,
    refetch,
    role: me?.role ?? "customer",
    isAdmin: !!me?.isAdmin,
    /** Works in the area of the operator, see `isOperatorAdmin`. */
    isOperator: !!ctx?.isOperator,
    isMontageAdmin: !!me?.isMontageAdmin,
    isMonteur: me?.role === "monteur",
    /** The calendar shows teams: without one there is nothing to see. */
    canViewMontageCalendar: !!ctx && canViewMontageCalendar(ctx),
    hasRight: (...wanted: string[]) => hasAnyRight(rights, wanted),
    /** Sees offers, prices and what things cost. */
    canSeePrices: !!ctx && canSeePrices(ctx),
    /** May write offers, prices, partners and articles. */
    canManageOffers: !!ctx && canManageOffers(ctx),
    /** May release an offer, document or invoice. */
    canRelease: !!ctx && canRelease(ctx),
    /** „Kontakte“: may read, and may change them. */
    canSeeContacts: !!ctx && canSeeContacts(ctx),
    canManageContacts: !!ctx && canManageContacts(ctx),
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
    /** May start conversations and folders. */
    canWriteSubmit: (
      submit: Pick<SubmitAccessShape, "members"> | null | undefined,
      kind: SubmitContentKind,
      isCustomer: boolean
    ) => !!ctx && !!submit && mayWriteInSubmit(ctx, submit, kind, isCustomer),
    /** May add steps; not the customer who sent the Anfrage. */
    canCreateSteps: (
      submit: Pick<SubmitAccessShape, "members"> | null | undefined,
      isCustomer: boolean
    ) => !!ctx && !!submit && canCreateSteps(ctx, submit, isCustomer),
    /** May change what was typed in „Neue Anfrage“. */
    canEditManualEntry: (
      submit: Pick<SubmitAccessShape, "members"> | null | undefined,
      isCustomer: boolean
    ) => !!ctx && !!submit && canEditManualEntry(ctx, submit, isCustomer),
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
