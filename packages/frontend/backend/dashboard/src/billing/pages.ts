/** What the pages about subscriptions get from the server. Only types. */
import type { LegalLink } from "../companies/legal";
import type { CompanyKind, CompanyState } from "../platform/companyRules";
import type { Coupon } from "./coupons";
import type { BillingInterval, Plan, PlanPrice } from "./plans";
import type { Revenue } from "./revenue";
import type { RoomUsage } from "./rooms";
import type {
  GatewayMode,
  PaymentView,
  PaymentWay,
  SubscriptionView,
} from "./subscriptionRules";
import type { InvoiceData, InvoiceTax, UidCheck } from "./vat";

/** Page „Abo“ of a company. */
export interface SubscriptionPage {
  subscription: SubscriptionView;
  /** The plan it runs on, also if nobody can choose it any more. */
  plan: Plan | null;
  /** Without one: the plan whose limits count until then, if any do. */
  lentPlanName: string | null;
  /** What can be chosen, in this order. */
  plans: Plan[];
  /** Nothing runs yet, so choosing means ordering. */
  isOrder: boolean;
  usage: RoomUsage[];
  /** From here on the page warns. */
  warnPercent: number;
  payments: PaymentView[];

  invoiceData: InvoiceData;
  /** False: taken from the letterhead, not checked by anybody yet. */
  isInvoiceDataSaved: boolean;
  uidCheck: UidCheck;
  tax: InvoiceTax;
  ways: Record<PaymentWay, boolean>;
  /** Null: nothing can be paid online here. */
  mode: GatewayMode | null;
  /** Invoices and card can be looked at there. */
  hasPortal: boolean;
  /** What is accepted with an order, each with where to read it. */
  terms: { version: string; links: LegalLink[] };
  /** Is the trial still free for this company? */
  mayTry: boolean;
  trialNeedsPayment: boolean;
  noticeDays: number;
}

/** What a choice costs and means, before somebody says yes. */
export interface Quote {
  /** "order": the first plan; the others: see `changeTiming`. */
  timing: "order" | "now" | "periodEnd";
  interval: BillingInterval;
  price: PlanPrice;
  discount: { code: string; text: string; cents: number } | null;
  /** For a whole month or year, after the voucher. */
  netCents: number;
  taxCents: number;
  grossCents: number;
  tax: InvoiceTax;
  trialDays: number;
  /** To pay at once, with tax. */
  dueCents: number;
  /** When it counts; goes back with the order, so the amount stays. */
  at: string;
  /** What will not fit into the new plan. */
  tooMuch: RoomUsage[];
}

/** One line of the operator's page „Abos“. */
export interface SubscriptionRow {
  company: { id: string; name: string; kind: CompanyKind; state: CompanyState };
  subscription: SubscriptionView;
  /** Pays less or more than the plan costs today. */
  hasOldPrice: boolean;
  mayPayByInvoice: boolean;
  extraTimeUntil: string | null;
  cancelReason: string;
  settledAt: string | null;
}

export interface SubscriptionsOverview {
  rows: SubscriptionRow[];
  mode: GatewayMode | null;
  /** Why nothing can be paid online. */
  problem: string | null;
  /** False: the service cannot tell us anything. */
  isWebhookReady: boolean;
  /** Which texts of „Rechtliches“ are missing, in a sentence. */
  missingTerms: string | null;
  /** When the daily run last got through for a company. */
  lastRunAt: string | null;
  lastEventAt: string | null;
}

/** One company on the operator's page. */
export interface SubscriptionDetails {
  row: SubscriptionRow;
  payments: PaymentView[];
  invoiceData: InvoiceData;
  uidCheck: UidCheck;
  tax: InvoiceTax;
  terms: { version: string; url: string; at: string; by: string } | null;
  /** Every plan, to start one by hand. */
  plans: Plan[];
}

export interface PlansPage {
  plans: (Plan & {
    /** How many companies run on it. */
    companies: number;
    /** How many of them pay another price than it costs today. */
    oldPrices: number;
  })[];
  coupons: Coupon[];
  noticeDays: number;
}

export type RevenuePage = Revenue & { mode: GatewayMode | null };
