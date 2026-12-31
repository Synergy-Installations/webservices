import { Schema, Types } from "mongoose";
import { PAYMENT_LIMITS, PAYMENT_SOURCES } from "../../closing/payments";
import { defineModel } from "../utils/defineModel";
import { centsField } from "../utils/platformSchemas";

/** Money that arrived for an invoice (closing/payments.ts). Only the office. */
export interface PaymentInterface {
  _id: Types.ObjectId;
  tenantId: string;
  submitId: Types.ObjectId;
  invoiceId: Types.ObjectId;
  cents: number;
  day: string;
  source: keyof typeof PAYMENT_SOURCES;
  note: string;
  /** Hash of the line in the bank statement; null: entered by hand. */
  bankKey: string | null;
  byUserId: string;
  byName: string;
  createdAt: Date;
}

const PaymentSchema = new Schema<PaymentInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    invoiceId: { type: Schema.Types.ObjectId, ref: "Invoice", required: true },
    cents: centsField,
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    source: {
      type: String,
      enum: Object.keys(PAYMENT_SOURCES),
      required: true,
    },
    note: { type: String, default: "", maxlength: PAYMENT_LIMITS.note },
    bankKey: { type: String, default: null },
    byUserId: { type: String, required: true },
    byName: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

PaymentSchema.index({ submitId: 1 });
PaymentSchema.index({ invoiceId: 1, day: 1 });
PaymentSchema.index({ tenantId: 1, day: 1 });
// One line of a bank statement is entered once.
PaymentSchema.index(
  { tenantId: 1, bankKey: 1 },
  { unique: true, partialFilterExpression: { bankKey: { $type: "string" } } }
);

export default defineModel<PaymentInterface>(
  "Payment",
  "company",
  PaymentSchema
);
