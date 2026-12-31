import { Document, Schema, Types } from "mongoose";
import {
  GATEWAY_MODES,
  type GatewayMode,
  type PaymentState,
} from "../../billing/subscriptionRules";
import { defineModel } from "../utils/defineModel";

/**
 * One invoice to a company for its subscription: a copy of the one at
 * Stripe, or an entry for „auf Rechnung“. Belongs to the company that pays.
 */
export interface SubscriptionPaymentInterface extends Document<Types.ObjectId> {
  tenantId: string;
  /** Id at the payment service, or „period:<first day>“ for own entries. */
  invoiceId: string;
  mode: GatewayMode | null;
  number: string;
  /** „Paket Basis, Jänner 2027“ */
  text: string;
  planId: string | null;
  state: PaymentState;
  netCents: number;
  taxCents: number;
  grossCents: number;
  /** Has to stand on the invoice, e.g. Reverse Charge. */
  taxNote: string;
  issuedAt: Date;
  dueAt: Date | null;
  paidAt: Date | null;
  url: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const cents = { type: Number, required: true };

const SubscriptionPaymentSchema = new Schema<SubscriptionPaymentInterface>(
  {
    invoiceId: { type: String, required: true },
    mode: { type: String, enum: [...GATEWAY_MODES, null], default: null },
    number: { type: String, default: "", maxlength: 80 },
    text: { type: String, default: "", maxlength: 300 },
    planId: { type: String, default: null },
    state: { type: String, enum: ["open", "paid", "void"], required: true },
    netCents: cents,
    taxCents: cents,
    grossCents: cents,
    taxNote: { type: String, default: "" },
    issuedAt: { type: Date, required: true },
    dueAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    url: { type: String, default: null },
  },
  { timestamps: true }
);

SubscriptionPaymentSchema.index(
  { tenantId: 1, invoiceId: 1 },
  { unique: true }
);
SubscriptionPaymentSchema.index({ paidAt: 1 });

export default defineModel<SubscriptionPaymentInterface>(
  "SubscriptionPayment",
  "company",
  SubscriptionPaymentSchema
);
