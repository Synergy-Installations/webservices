import { Document, Schema, Types } from "mongoose";
import type { BillingInterval } from "../../billing/plans";
import {
  GATEWAY_MODES,
  type GatewayMode,
  PAYMENT_WAYS,
  type PaymentWay,
  type PlannedChange,
  SUBSCRIPTION_STATES,
  type SubscriptionState,
} from "../../billing/subscriptionRules";
import {
  type InvoiceData,
  NO_INVOICE_DATA,
  NO_UID_CHECK,
  type UidCheck,
} from "../../billing/vat";
import { defineModel } from "../utils/defineModel";

export interface StoredDiscount {
  code: string;
  percent: number | null;
  cents: number | null;
  /** Null: as long as the subscription runs. */
  endsAt: Date | null;
}

export interface StoredPlannedChange extends Omit<PlannedChange, "at"> {
  at: Date;
  /** Already known at the payment service, or done by us. */
  isScheduled: boolean;
}

/**
 * What a company has to do with the operator about money: plan, invoice data
 * and how far it is paid. One per company, there from the first look at the
 * page „Abo“ on. For Stripe this is a copy; what counts is there.
 */
export interface SubscriptionInterface extends Document<Types.ObjectId> {
  tenantId: string;
  state: SubscriptionState;
  payment: PaymentWay | null;
  mode: GatewayMode | null;
  /** Ids at the payment service. */
  customerId: string | null;
  subscriptionId: string | null;
  checkoutId: string | null;

  planId: string | null;
  /** As it was called when it was chosen. */
  planName: string;
  interval: BillingInterval;
  persons: number;
  /** What was agreed: a new price of the plan changes nothing here. */
  baseCents: number;
  personCents: number;
  discount: StoredDiscount | null;
  planned: StoredPlannedChange | null;

  freeSince: Date | null;
  startedAt: Date | null;
  anchor: Date | null;
  trialEndsAt: Date | null;
  periodStart: Date | null;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  cancelReason: string;
  cancelledAt: Date | null;
  pastDueSince: Date | null;
  endedAt: Date | null;
  extraTimeUntil: Date | null;
  /** Set as long as this made the company read-only, and not the operator. */
  lockedAt: Date | null;
  hasHadTrial: boolean;

  openInvoice: { url: string | null; grossCents: number } | null;
  paidWith: string;

  /** The operator allows „auf Rechnung“. */
  mayPayByInvoice: boolean;
  invoiceData: InvoiceData;
  uidCheck: UidCheck;
  terms: {
    version: string;
    url: string;
    at: Date;
    /** Mongo `User._id`. */
    by: string;
  } | null;

  /** Mails that went out (`Notice.key`). */
  notices: string[];
  /** Counts what was changed at the payment service: part of each key there. */
  revision: number;
  /** When the state was asked for that is stored here. */
  syncedAt: Date | null;
  /** The last daily run that got through. */
  settledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const text = { type: String, default: "" };
const date = { type: Date, default: null };
const id = { type: String, default: null };
const count = { type: Number, default: 0, min: 0 };
const part = (definition: object) => ({
  type: new Schema(definition, { _id: false }),
  default: null,
});

const SubscriptionSchema = new Schema<SubscriptionInterface>(
  {
    state: { type: String, enum: SUBSCRIPTION_STATES, default: "none" },
    payment: { type: String, enum: [...PAYMENT_WAYS, null], default: null },
    mode: { type: String, enum: [...GATEWAY_MODES, null], default: null },
    customerId: id,
    subscriptionId: id,
    checkoutId: id,

    planId: id,
    planName: text,
    interval: { type: String, enum: ["month", "year"], default: "month" },
    persons: count,
    baseCents: count,
    personCents: count,
    discount: part({
      code: text,
      percent: { type: Number, default: null },
      cents: { type: Number, default: null },
      endsAt: date,
    }),
    planned: part({
      planId: { type: String, required: true },
      interval: { type: String, required: true },
      persons: count,
      baseCents: count,
      personCents: count,
      at: { type: Date, required: true },
      reason: { type: String, enum: ["company", "price"], required: true },
      isScheduled: { type: Boolean, default: false },
    }),

    freeSince: date,
    startedAt: date,
    anchor: date,
    trialEndsAt: date,
    periodStart: date,
    periodEnd: date,
    cancelAtPeriodEnd: { type: Boolean, default: false },
    cancelReason: { type: String, default: "", maxlength: 500 },
    cancelledAt: date,
    pastDueSince: date,
    endedAt: date,
    extraTimeUntil: date,
    lockedAt: date,
    hasHadTrial: { type: Boolean, default: false },

    openInvoice: part({ url: id, grossCents: count }),
    paidWith: text,

    mayPayByInvoice: { type: Boolean, default: false },
    invoiceData: {
      type: new Schema(
        Object.fromEntries(
          Object.entries(NO_INVOICE_DATA).map(([field, standard]) => [
            field,
            { type: String, default: standard },
          ])
        ),
        { _id: false }
      ),
      default: () => ({}),
    },
    uidCheck: {
      type: new Schema(
        {
          state: { type: String, default: NO_UID_CHECK.state },
          uid: text,
          checkedAt: id,
          requestId: text,
          name: text,
        },
        { _id: false }
      ),
      default: () => ({}),
    },
    terms: part({
      version: text,
      url: text,
      at: { type: Date, required: true },
      by: { type: String, required: true },
    }),

    notices: { type: [String], default: [] },
    revision: count,
    syncedAt: date,
    settledAt: date,
  },
  { timestamps: true }
);

SubscriptionSchema.index({ tenantId: 1 }, { unique: true });

export default defineModel<SubscriptionInterface>(
  "Subscription",
  "company",
  SubscriptionSchema
);
