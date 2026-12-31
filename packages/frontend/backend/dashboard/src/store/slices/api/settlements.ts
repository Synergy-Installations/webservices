import type { Invoice } from "../../../closing/invoice";
import type { Company } from "../../../platform/company";
import type { AssignmentNote } from "../../../portal/guestViews";
import type { IncomingState, SettlementKind } from "../../../portal/settlement";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

/** An invoice of the own company for a job, and what became of it there. */
export type JobInvoice = Invoice & {
  arrival: {
    state: IncomingState;
    notes: AssignmentNote[];
    paidOn: string | null;
  } | null;
  /** Has its number, but did not arrive. */
  isStuck: boolean;
};
export interface JobInvoices {
  invoices: JobInvoice[];
  issuer: Company;
  /** The other company takes invoices here. */
  isOpen: boolean;
  openId: string | null;
}

/** An invoice of a Subfirma, at the company it worked for. */
export interface IncomingInvoiceView extends Pick<
  Invoice,
  "content" | "issuer"
> {
  id: string;
  submitId: string;
  project: string;
  company: string;
  number: string;
  issuedOn: string;
  dueOn: string;
  state: IncomingState;
  notes: AssignmentNote[];
  paidOn: string | null;
  cancelledBy: string | null;
}
export interface IncomingInvoices {
  invoices: IncomingInvoiceView[];
  mayRelease: boolean;
}

/** Sending twice would be two invoices: never by itself. */
const once = { maxRetries: 0 };
const INCOMING = { type: "Settlements", id: "INCOMING" } as const;
const ofJob = (jobId: string) =>
  ({ type: "Settlements", id: `JOB-${jobId}` }) as const;
const jobUrl = (jobId: string, rest = "") =>
  `dashboard/jobs/${jobId}/invoices${rest}`;

/** „Abrechnung mit Subfirmen“, for both sides. */
export const settlementsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getJobInvoices: build.query<Answer<JobInvoices>, string>({
      query: (jobId) => ({ url: jobUrl(jobId) }),
      providesTags: (_result, _error, jobId) => [ofJob(jobId)],
    }),
    startJobInvoice: build.mutation<
      Answer<JobInvoices>,
      { jobId: string; kind: SettlementKind }
    >({
      extraOptions: once,
      query: ({ jobId, kind }) => ({
        url: jobUrl(jobId),
        method: "POST",
        body: { kind },
      }),
      invalidatesTags: (_result, _error, { jobId }) => [ofJob(jobId)],
    }),
    saveJobInvoice: build.mutation<
      Answer<JobInvoices>,
      { jobId: string; invoiceId: string; revision: number; content: unknown }
    >({
      extraOptions: once,
      query: ({ jobId, invoiceId, ...body }) => ({
        url: jobUrl(jobId, `/${invoiceId}`),
        method: "PUT",
        body,
      }),
      invalidatesTags: (_result, _error, { jobId }) => [ofJob(jobId)],
    }),
    deleteJobInvoice: build.mutation<
      Answer<JobInvoices>,
      { jobId: string; invoiceId: string }
    >({
      extraOptions: once,
      query: ({ jobId, invoiceId }) => ({
        url: jobUrl(jobId, `/${invoiceId}`),
        method: "DELETE",
      }),
      invalidatesTags: (_result, _error, { jobId }) => [ofJob(jobId)],
    }),
    runJobInvoiceAction: build.mutation<
      Answer<JobInvoices>,
      {
        jobId: string;
        invoiceId: string;
        body:
          | { action: "send"; revision: number }
          | { action: "answer"; text: string }
          | { action: "cancel"; reason: string };
      }
    >({
      extraOptions: once,
      query: ({ jobId, invoiceId, body }) => ({
        url: jobUrl(jobId, `/${invoiceId}/action`),
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, _error, { jobId }) => [ofJob(jobId)],
    }),
    getIncomingInvoices: build.query<Answer<IncomingInvoices>, void>({
      query: () => ({ url: "dashboard/incoming-invoices" }),
      providesTags: [INCOMING],
    }),
    moveIncomingInvoice: build.mutation<
      Answer<IncomingInvoices>,
      {
        id: string;
        body:
          | { action: "ask"; text: string }
          | { action: "approve" }
          | { action: "pay"; paidOn: string };
      }
    >({
      extraOptions: once,
      query: ({ id, body }) => ({
        url: `dashboard/incoming-invoices/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: [INCOMING],
    }),
  }),
});

export const {
  useGetJobInvoicesQuery,
  useStartJobInvoiceMutation,
  useSaveJobInvoiceMutation,
  useDeleteJobInvoiceMutation,
  useRunJobInvoiceActionMutation,
  useGetIncomingInvoicesQuery,
  useMoveIncomingInvoiceMutation,
} = settlementsApi;
