import type {
  BankMapping,
  BankSuggestion,
  OpenInvoice,
} from "../../../closing/bankStatement";
import type {
  DunningKind,
  InvoiceAccount,
  PaymentErrors,
  PaymentRow,
} from "../../../closing/payments";
import type { JobMoney } from "../../../portal/jobMoney";
import { api } from "./api";

/** What is sent and paid of the invoices of one Anfrage. */
export interface AccountsView {
  /** By the id of the invoice. */
  accounts: Record<string, InvoiceAccount>;
  /** Address of the customer; "" if there is none. */
  mailTo: string;
  /** „Rechnungen verschicken“ is on. */
  sends: boolean;
  /** „Zahlungen verfolgen“ is on. */
  tracks: boolean;
  mayWrite: boolean;
  maySend: boolean;
}

export interface PaymentsView {
  rows: PaymentRow[];
  /** Invoices to other companies, only to read. */
  jobs: JobMoney[];
  mayWrite: boolean;
}

export interface BankAnswer {
  rows: BankSuggestion[];
  /** Lines that are no money that came in. */
  skipped: number;
  open: OpenInvoice[];
  /** How many were entered; null: only looked at. */
  applied: number | null;
}

export interface PaymentProblem {
  error: string;
  fields?: PaymentErrors & { to?: string; termDay?: string };
}

type Answer<T> = { success: boolean; data: T };
type OfInvoice = { submitId: string; invoiceId: string };
export type Receiver = { to: string } | { isByHand: true };

const url = ({ submitId, invoiceId }: OfInvoice, rest: string) =>
  `dashboard/submits/${submitId}/invoices/${invoiceId}/${rest}`;

/** A click that sends or enters something is never repeated by itself. */
const extraOptions = { maxRetries: 0 };

/** For the office; the routes check the rights. */
export const paymentsApi = api.injectEndpoints({
  endpoints: (build) => {
    const change = <T extends OfInvoice>(
      path: (args: T) => string,
      method: "POST" | "DELETE" = "POST"
    ) =>
      build.mutation<Answer<AccountsView>, T>({
        extraOptions,
        query: (args) => {
          const { submitId, invoiceId, ...body } = args;
          return {
            url: url({ submitId, invoiceId }, path(args)),
            method,
            ...(method === "POST" ? { body } : {}),
          };
        },
        // The lists, and the page of the invoice itself.
        invalidatesTags: ["Payments"],
      });
    return {
      getAccounts: build.query<Answer<AccountsView>, string>({
        extraOptions: { maxRetries: 1 },
        query: (submitId) => ({
          url: `dashboard/submits/${submitId}/invoices/accounts`,
        }),
        providesTags: ["Payments"],
      }),
      sendInvoice: change<OfInvoice & Receiver & { seen: number }>(
        () => "send"
      ),
      sendReminder: change<
        OfInvoice & Receiver & { kind: DunningKind; termDay: string }
      >(() => "reminder"),
      addPayment: change<
        OfInvoice & { cents: string; day: string; note: string }
      >(() => "payments"),
      removePayment: change<OfInvoice & { paymentId: string }>(
        ({ paymentId }) => `payments/${paymentId}`,
        "DELETE"
      ),
      getPayments: build.query<Answer<PaymentsView>, void>({
        extraOptions: { maxRetries: 1 },
        query: () => ({ url: "dashboard/payments" }),
        providesTags: ["Payments"],
      }),
      importPayments: build.mutation<
        Answer<BankAnswer>,
        {
          kind: string;
          content: string;
          mapping: BankMapping;
          choices?: { row: number; invoiceId: string }[];
        }
      >({
        extraOptions,
        query: (body) => ({
          url: "dashboard/payments/import",
          method: "POST",
          body,
        }),
        invalidatesTags: (result) => (result?.data.applied ? ["Payments"] : []),
      }),
    };
  },
});

export const {
  useGetAccountsQuery,
  useSendInvoiceMutation,
  useSendReminderMutation,
  useAddPaymentMutation,
  useRemovePaymentMutation,
  useGetPaymentsQuery,
  useImportPaymentsMutation,
} = paymentsApi;
