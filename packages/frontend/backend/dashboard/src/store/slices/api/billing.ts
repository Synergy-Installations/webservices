import type { Coupon, CouponInput } from "../../../billing/coupons";
import type {
  PlansPage,
  Quote,
  RevenuePage,
  SubscriptionDetails,
  SubscriptionPage,
  SubscriptionsOverview,
} from "../../../billing/pages";
import type { Plan, PlanChoice, PlanInput } from "../../../billing/plans";
import type { SimulationView } from "../../../billing/simulatedGateway";
import type { PaymentState } from "../../../billing/subscriptionRules";
import type { InvoiceData, UidCheck } from "../../../billing/vat";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

const OWN = "dashboard/subscription";
const PLANS = "dashboard/operator/plans";
const COMPANIES = "dashboard/operator/subscriptions";

/** A refused order is an answer, not flakiness: never repeated by itself. */
const once = { maxRetries: 0 } as const;
const few = { maxRetries: 1 } as const;

/** "Me" says what the company may do and which functions it has. */
const EVERYTHING_OF_MINE = [
  "Subscriptions",
  { type: "Me", id: "SELF" },
] as const;

type Prices = { baseCents: number | null; personCents: number | null };

/** Plans, subscriptions and what comes in. Admins only; the routes check. */
export const billingApi = api.injectEndpoints({
  endpoints: (build) => ({
    /* The company */
    getSubscription: build.query<Answer<SubscriptionPage>, void>({
      extraOptions: few,
      query: () => ({ url: OWN }),
      // Changes without this page: ask again each time it opens.
      keepUnusedDataFor: 0,
      providesTags: ["Subscriptions"],
    }),
    saveInvoiceData: build.mutation<
      Answer<{ uidCheck: UidCheck }>,
      InvoiceData
    >({
      extraOptions: once,
      query: (body) => ({ url: `${OWN}/invoice-data`, method: "PUT", body }),
      invalidatesTags: ["Subscriptions"],
    }),
    /** What a choice costs. The amount is only good for a while. */
    getQuote: build.query<Answer<Quote>, PlanChoice & { coupon: string }>({
      extraOptions: few,
      query: (body) => ({ url: `${OWN}/quote`, method: "POST", body }),
      keepUnusedDataFor: 0,
      providesTags: ["Subscriptions"],
    }),
    orderPlan: build.mutation<
      Answer<{ url: string | null }>,
      PlanChoice & {
        coupon: string;
        way: "stripe" | "invoice";
        accepted: boolean;
        termsVersion: string;
      }
    >({
      extraOptions: once,
      query: (body) => ({ url: `${OWN}/order`, method: "POST", body }),
      invalidatesTags: [...EVERYTHING_OF_MINE],
    }),
    changePlan: build.mutation<
      Answer<{ url: string | null; timing: "now" | "periodEnd" }>,
      PlanChoice & { at: string }
    >({
      extraOptions: once,
      query: (body) => ({ url: `${OWN}/change`, method: "POST", body }),
      invalidatesTags: [...EVERYTHING_OF_MINE],
    }),
    dropPlannedChange: build.mutation<Answer<null>, void>({
      extraOptions: once,
      query: () => ({ url: `${OWN}/change`, method: "DELETE" }),
      invalidatesTags: ["Subscriptions"],
    }),
    cancelSubscription: build.mutation<Answer<null>, { reason: string }>({
      extraOptions: once,
      query: (body) => ({ url: `${OWN}/cancel`, method: "POST", body }),
      invalidatesTags: ["Subscriptions"],
    }),
    undoCancel: build.mutation<Answer<null>, void>({
      extraOptions: once,
      query: () => ({ url: `${OWN}/cancel`, method: "DELETE" }),
      invalidatesTags: ["Subscriptions"],
    }),
    openPortal: build.mutation<Answer<{ url: string }>, void>({
      extraOptions: once,
      query: () => ({ url: `${OWN}/portal`, method: "POST" }),
    }),

    /* The pretended payment service, only while developing */
    getSimulation: build.query<Answer<SimulationView | null>, void>({
      extraOptions: once,
      query: () => ({ url: `${OWN}/simulation` }),
      keepUnusedDataFor: 0,
      providesTags: ["Subscriptions"],
    }),
    simulate: build.mutation<
      Answer<SimulationView | null>,
      { works: boolean } | { days: number }
    >({
      extraOptions: once,
      query: (body) => ({ url: `${OWN}/simulation`, method: "POST", body }),
      invalidatesTags: [...EVERYTHING_OF_MINE],
    }),

    /* The operator */
    getPlans: build.query<Answer<PlansPage>, void>({
      extraOptions: few,
      query: () => ({ url: PLANS }),
      providesTags: ["Plans"],
    }),
    savePlan: build.mutation<
      Answer<Plan>,
      { id: string | null; plan: PlanInput }
    >({
      extraOptions: once,
      query: ({ id, plan }) => ({
        url: id ? `${PLANS}/${id}` : PLANS,
        method: id ? "PUT" : "POST",
        body: plan,
      }),
      invalidatesTags: ["Plans", "Subscriptions"],
    }),
    retirePlan: build.mutation<Answer<Plan>, { id: string; retired: boolean }>({
      extraOptions: once,
      query: ({ id, retired }) => ({
        url: `${PLANS}/${id}`,
        method: "PATCH",
        body: { retired },
      }),
      invalidatesTags: ["Plans"],
    }),
    deletePlan: build.mutation<Answer<null>, string>({
      extraOptions: once,
      query: (id) => ({ url: `${PLANS}/${id}`, method: "DELETE" }),
      invalidatesTags: ["Plans"],
    }),
    announceNewPrice: build.mutation<Answer<{ companies: number }>, string>({
      extraOptions: once,
      query: (id) => ({ url: `${PLANS}/${id}/move`, method: "POST" }),
      invalidatesTags: ["Plans", "Subscriptions"],
    }),
    createCoupon: build.mutation<Answer<Coupon>, CouponInput>({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/operator/coupons",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Plans"],
    }),
    retireCoupon: build.mutation<
      Answer<Coupon>,
      { id: string; retired: boolean }
    >({
      extraOptions: once,
      query: ({ id, retired }) => ({
        url: `dashboard/operator/coupons/${id}`,
        method: "PATCH",
        body: { retired },
      }),
      invalidatesTags: ["Plans"],
    }),
    getSubscriptions: build.query<Answer<SubscriptionsOverview>, void>({
      extraOptions: few,
      query: () => ({ url: COMPANIES }),
      keepUnusedDataFor: 0,
      providesTags: ["Subscriptions"],
    }),
    checkSubscriptions: build.mutation<
      Answer<{
        events?: Record<string, number> | null;
        run?: { settled: number; failed: number; left: number };
      }>,
      { what: "events" | "all" }
    >({
      extraOptions: once,
      query: (body) => ({ url: `${COMPANIES}/check`, method: "POST", body }),
      invalidatesTags: ["Subscriptions", "Revenue"],
    }),
    getCompanySubscription: build.query<Answer<SubscriptionDetails>, string>({
      extraOptions: few,
      query: (companyId) => ({ url: `${COMPANIES}/${companyId}` }),
      keepUnusedDataFor: 0,
      providesTags: ["Subscriptions"],
    }),
    saveAgreement: build.mutation<
      Answer<SubscriptionDetails>,
      {
        companyId: string;
        mayPayByInvoice?: boolean;
        /** Day, or null for none. */
        extraTimeUntil?: string | null;
      }
    >({
      extraOptions: once,
      query: ({ companyId, ...body }) => ({
        url: `${COMPANIES}/${companyId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["Subscriptions", "Companies"],
    }),
    startSubscription: build.mutation<
      Answer<SubscriptionDetails>,
      PlanChoice & Prices & { companyId: string; trialDays: number }
    >({
      extraOptions: once,
      query: ({ companyId, ...body }) => ({
        url: `${COMPANIES}/${companyId}`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["Subscriptions", "Plans", "Revenue"],
    }),
    endSubscription: build.mutation<Answer<SubscriptionDetails>, string>({
      extraOptions: once,
      query: (companyId) => ({
        url: `${COMPANIES}/${companyId}`,
        method: "DELETE",
      }),
      invalidatesTags: ["Subscriptions", "Plans", "Revenue"],
    }),
    markPayment: build.mutation<
      Answer<SubscriptionDetails>,
      {
        companyId: string;
        paymentId: string;
        state: PaymentState;
        paidOn: string;
        number: string;
      }
    >({
      extraOptions: once,
      query: ({ companyId, paymentId, ...body }) => ({
        url: `${COMPANIES}/${companyId}/payments/${paymentId}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["Subscriptions", "Revenue"],
    }),
    getRevenue: build.query<Answer<RevenuePage>, void>({
      extraOptions: few,
      query: () => ({ url: "dashboard/operator/revenue" }),
      keepUnusedDataFor: 0,
      providesTags: ["Revenue"],
    }),
  }),
});

export const {
  useGetSubscriptionQuery,
  useSaveInvoiceDataMutation,
  useGetQuoteQuery,
  useOrderPlanMutation,
  useChangePlanMutation,
  useDropPlannedChangeMutation,
  useCancelSubscriptionMutation,
  useUndoCancelMutation,
  useOpenPortalMutation,
  useGetSimulationQuery,
  useSimulateMutation,
  useGetPlansQuery,
  useSavePlanMutation,
  useRetirePlanMutation,
  useDeletePlanMutation,
  useAnnounceNewPriceMutation,
  useCreateCouponMutation,
  useRetireCouponMutation,
  useGetSubscriptionsQuery,
  useCheckSubscriptionsMutation,
  useGetCompanySubscriptionQuery,
  useSaveAgreementMutation,
  useStartSubscriptionMutation,
  useEndSubscriptionMutation,
  useMarkPaymentMutation,
  useGetRevenueQuery,
} = billingApi;
