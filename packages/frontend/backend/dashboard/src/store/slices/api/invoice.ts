import type { Invoice, InvoiceErrors } from "../../../closing/invoice";
import type { ExportFile } from "../../../closing/invoiceExport";
import type { Company } from "../../../platform/company";
import { api } from "./api";

export interface InvoicesView {
  /** The newest first. */
  invoices: Invoice[];
  /** The Firmendaten of now; a released invoice keeps its own. */
  issuer: Company;
  /** There is an accepted offer: Anzahlung and Teilrechnung are possible. */
  hasOffer: boolean;
  mayWrite: boolean;
  mayRelease: boolean;
  /** The invoice this change was about. */
  openId: string | null;
}

export interface InvoiceProblem {
  error: string;
  fields?: InvoiceErrors;
}

type Answer = { success: boolean; data: InvoicesView };
type OfInvoice = { submitId: string; invoiceId: string };

const url = (submitId: string, rest = "") =>
  `dashboard/submits/${submitId}/invoices${rest}`;

/** A click on „Freigeben“ is never repeated by itself. */
const extraOptions = { maxRetries: 0 };

/** Invoices of an Anfrage, for the office; the routes check the rights. */
export const invoiceApi = api.injectEndpoints({
  endpoints: (build) => {
    const onQueryStarted = async (
      { submitId }: { submitId: string },
      {
        dispatch,
        queryFulfilled,
      }: {
        dispatch: (action: any) => unknown;
        queryFulfilled: Promise<{ data: Answer }>;
      }
    ): Promise<void> => {
      try {
        const { data } = await queryFulfilled;
        dispatch(
          invoiceApi.util.updateQueryData("getInvoices", submitId, () => data)
        );
      } catch {
        // The page says so.
      }
    };
    return {
      getInvoices: build.query<Answer, string>({
        extraOptions: { maxRetries: 1 },
        query: (submitId) => ({ url: url(submitId) }),
        providesTags: (_result, _error, submitId) => [
          { type: "Invoices", id: submitId },
        ],
      }),
      createInvoice: build.mutation<
        Answer,
        { submitId: string } & (
          | { from: "work" | "partial" }
          | { from: "advance"; percent: string }
          | { from: "correct"; invoiceId: string }
        )
      >({
        extraOptions,
        query: ({ submitId, ...body }) => ({
          url: url(submitId),
          method: "POST",
          body,
        }),
        onQueryStarted,
      }),
      saveInvoice: build.mutation<
        Answer,
        OfInvoice & { revision: number; content: unknown }
      >({
        extraOptions,
        query: ({ submitId, invoiceId, ...body }) => ({
          url: url(submitId, `/${invoiceId}`),
          method: "PUT",
          body,
        }),
        onQueryStarted,
      }),
      deleteInvoice: build.mutation<Answer, OfInvoice>({
        extraOptions,
        query: ({ submitId, invoiceId }) => ({
          url: url(submitId, `/${invoiceId}`),
          method: "DELETE",
        }),
        onQueryStarted,
      }),
      runInvoiceAction: build.mutation<
        Answer,
        OfInvoice &
          (
            | { action: "release"; revision: number }
            | { action: "cancel"; reason: string }
          )
      >({
        extraOptions,
        query: ({ submitId, invoiceId, ...body }) => ({
          url: url(submitId, `/${invoiceId}/action`),
          method: "POST",
          body,
        }),
        onQueryStarted,
        // A released invoice decides whether the project can be opened again.
        invalidatesTags: (_result, _error, { submitId }) => [
          { type: "ProjectClosing", id: submitId },
          "Payments",
        ],
      }),
      exportInvoice: build.mutation<
        { success: boolean; data: ExportFile[] },
        OfInvoice & { format: string }
      >({
        extraOptions,
        query: ({ submitId, invoiceId, format }) => ({
          url: url(submitId, `/${invoiceId}/export?format=${format}`),
        }),
      }),
    };
  },
});

export const {
  useGetInvoicesQuery,
  useCreateInvoiceMutation,
  useSaveInvoiceMutation,
  useDeleteInvoiceMutation,
  useRunInvoiceActionMutation,
  useExportInvoiceMutation,
} = invoiceApi;
