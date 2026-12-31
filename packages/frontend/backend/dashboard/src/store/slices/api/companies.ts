import type {
  CompanyAdmin,
  CompanyNumbers,
} from "../../../companies/forOperator";
import type { DomainView } from "../../../companies/domainStore";
import type { Purposes } from "../../../companies/domains";
import type { CompanyColors, CompanyLook } from "../../../companies/look";
import type { CompanyPerson } from "../../../companies/people";
import type {
  SupportDays,
  SupportGrant,
  SupportLevel,
} from "../../../companies/supportRules";
import type { OperationsPage } from "../../../operations/notes";
import type { CompanyDetails } from "../../../platform/companies";
import type {
  CompanyState,
  NewCompanyInput,
} from "../../../platform/companyRules";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

/** A company in the list of the operator: counts, never contents. */
export type ListedCompany = Omit<CompanyDetails, "look"> & CompanyNumbers;

export interface OpenedCompany extends ListedCompany {
  admins: CompanyAdmin[];
  support: SupportGrant | null;
}

export interface AddressSettings {
  slug: string | null;
  domains: DomainView[];
  mayAddDomains: boolean;
  isReady: boolean;
  mayHaveDashboard: boolean;
}

export interface SupportSettings {
  running: (SupportGrant & { id: string }) | null;
  before: {
    id: string;
    level: SupportLevel;
    from: string;
    until: string;
    grantedBy: string;
  }[];
}

/** A refused save is an answer, not flakiness: never sent twice. */
const once = { maxRetries: 0 };
const LIST = { type: "Companies", id: "LIST" } as const;
const ME = { type: "Me", id: "SELF" } as const;

/** Companies: what they set up themselves, and what the operator does. */
export const companiesApi = api.injectEndpoints({
  endpoints: (build) => ({
    // --- Operator
    getCompanies: build.query<
      Answer<{
        companies: ListedCompany[];
        mayCreate: boolean;
        missingForDomains: string[];
      }>,
      void
    >({
      query: () => ({ url: "dashboard/operator/companies" }),
      providesTags: [LIST],
    }),
    createCompany: build.mutation<
      Answer<{ company: CompanyDetails; mailSent: boolean; message: string }>,
      NewCompanyInput
    >({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/operator/companies",
        method: "POST",
        body,
      }),
      invalidatesTags: [LIST],
    }),
    getCompany: build.query<Answer<OpenedCompany>, string>({
      query: (id) => ({ url: `dashboard/operator/companies/${id}` }),
      providesTags: (_answer, _error, id) => [{ type: "Companies", id }],
    }),
    setCompanyState: build.mutation<
      Answer<OpenedCompany>,
      { id: string; state: CompanyState; reason: string }
    >({
      extraOptions: once,
      query: ({ id, ...body }) => ({
        url: `dashboard/operator/companies/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_answer, _error, { id }) => [
        LIST,
        { type: "Companies", id },
      ],
    }),
    inviteCompanyAdmin: build.mutation<
      Answer<{ mailSent: boolean }>,
      { id: string; adminId: string }
    >({
      extraOptions: once,
      query: ({ id, adminId }) => ({
        url: `dashboard/operator/companies/${id}/invite`,
        method: "POST",
        body: { adminId },
      }),
    }),
    releaseCompanyDomain: build.mutation<
      Answer<OpenedCompany>,
      { id: string; host: string }
    >({
      extraOptions: once,
      query: ({ id, host }) => ({
        url: `dashboard/operator/companies/${id}/domains/${encodeURIComponent(host)}`,
        method: "DELETE",
      }),
      invalidatesTags: (_answer, _error, { id }) => [
        LIST,
        { type: "Companies", id },
      ],
    }),

    // --- Look
    getCompanyLook: build.query<Answer<CompanyLook>, void>({
      query: () => ({ url: "dashboard/settings/look" }),
      providesTags: ["CompanyLook"],
    }),
    saveCompanyColors: build.mutation<Answer<CompanyLook>, CompanyColors>({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/settings/look",
        method: "PUT",
        body,
      }),
      invalidatesTags: ["CompanyLook", ME],
    }),
    saveCompanyLogo: build.mutation<Answer<CompanyLook>, File>({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/settings/look/logo",
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body,
      }),
      invalidatesTags: ["CompanyLook", ME],
    }),
    removeCompanyLogo: build.mutation<Answer<CompanyLook>, void>({
      extraOptions: once,
      query: () => ({ url: "dashboard/settings/look/logo", method: "DELETE" }),
      invalidatesTags: ["CompanyLook", ME],
    }),

    // --- People
    getCompanyPeople: build.query<Answer<CompanyPerson[]>, void>({
      query: () => ({ url: "dashboard/settings/people" }),
      // "MontageUsers": the rights are saved by the user management.
      providesTags: ["CompanyPeople", { type: "MontageUsers", id: "LIST" }],
    }),
    inviteCompanyPerson: build.mutation<
      Answer<{ people: CompanyPerson[]; mailSent: boolean }>,
      {
        emailAddress: string;
        firstName: string;
        lastName: string;
        template: string;
        montageTeamId: string | null;
      }
    >({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/settings/people",
        method: "POST",
        body,
      }),
      invalidatesTags: ["CompanyPeople", "MontageUsers"],
    }),
    remindCompanyPerson: build.mutation<Answer<{ mailSent: boolean }>, string>({
      extraOptions: once,
      query: (id) => ({
        url: `dashboard/settings/people/${id}/invite`,
        method: "POST",
      }),
    }),
    removeCompanyPerson: build.mutation<
      Answer<{ people: CompanyPerson[]; projects: number }>,
      string
    >({
      extraOptions: once,
      query: (id) => ({
        url: `dashboard/settings/people/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["CompanyPeople", "MontageUsers", ME],
    }),

    // --- Addresses
    getCompanyAddress: build.query<Answer<AddressSettings>, void>({
      query: () => ({ url: "dashboard/settings/address" }),
      providesTags: ["CompanyAddresses"],
    }),
    saveCompanySlug: build.mutation<Answer<AddressSettings>, string>({
      extraOptions: once,
      query: (slug) => ({
        url: "dashboard/settings/address",
        method: "PUT",
        body: { slug },
      }),
      invalidatesTags: ["CompanyAddresses"],
    }),
    addCompanyDomain: build.mutation<
      Answer<AddressSettings>,
      { host: string; purposes: Purposes }
    >({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/settings/address/domains",
        method: "POST",
        body,
      }),
      invalidatesTags: ["CompanyAddresses"],
    }),
    saveDomainPurposes: build.mutation<
      Answer<AddressSettings>,
      { id: string; purposes: Purposes }
    >({
      extraOptions: once,
      query: ({ id, purposes }) => ({
        url: `dashboard/settings/address/domains/${id}`,
        method: "PUT",
        body: { purposes },
      }),
      invalidatesTags: ["CompanyAddresses"],
    }),
    checkCompanyDomain: build.mutation<
      Answer<AddressSettings> & { problem: string | null },
      string
    >({
      extraOptions: once,
      query: (id) => ({
        url: `dashboard/settings/address/domains/${id}/check`,
        method: "POST",
      }),
      invalidatesTags: ["CompanyAddresses"],
    }),
    removeCompanyDomain: build.mutation<Answer<AddressSettings>, string>({
      extraOptions: once,
      query: (id) => ({
        url: `dashboard/settings/address/domains/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: ["CompanyAddresses"],
    }),

    // --- Help
    getSupportAccess: build.query<Answer<SupportSettings>, void>({
      query: () => ({ url: "dashboard/settings/support" }),
      providesTags: ["SupportAccess"],
    }),
    grantSupportAccess: build.mutation<
      Answer<SupportSettings>,
      { days: SupportDays; level: SupportLevel }
    >({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/settings/support",
        method: "POST",
        body,
      }),
      invalidatesTags: ["SupportAccess"],
    }),
    endSupportAccess: build.mutation<Answer<SupportSettings>, void>({
      extraOptions: once,
      query: () => ({ url: "dashboard/settings/support", method: "DELETE" }),
      invalidatesTags: ["SupportAccess"],
    }),
    // --- „Betrieb“, for the operator
    getOperations: build.query<Answer<OperationsPage>, void>({
      query: () => ({ url: "dashboard/operator/operations" }),
      // Goes on counting while the page is open.
      keepUnusedDataFor: 0,
    }),
  }),
});

export const {
  useGetCompaniesQuery,
  useCreateCompanyMutation,
  useGetCompanyQuery,
  useSetCompanyStateMutation,
  useInviteCompanyAdminMutation,
  useReleaseCompanyDomainMutation,
  useGetCompanyLookQuery,
  useSaveCompanyColorsMutation,
  useSaveCompanyLogoMutation,
  useRemoveCompanyLogoMutation,
  useGetCompanyPeopleQuery,
  useInviteCompanyPersonMutation,
  useRemindCompanyPersonMutation,
  useRemoveCompanyPersonMutation,
  useGetCompanyAddressQuery,
  useSaveCompanySlugMutation,
  useAddCompanyDomainMutation,
  useSaveDomainPurposesMutation,
  useCheckCompanyDomainMutation,
  useRemoveCompanyDomainMutation,
  useGetSupportAccessQuery,
  useGrantSupportAccessMutation,
  useEndSupportAccessMutation,
  useGetOperationsQuery,
} = companiesApi;
