import { Schema, Types } from "mongoose";
import { type LetterKind, LETTERS } from "../../closing/payments";
import { defineModel } from "../utils/defineModel";
import { centsField } from "../utils/platformSchemas";

/**
 * That an invoice, a reminder or a Mahnung went to the customer: when, where
 * to, and who sent it. Never changed.
 */
export interface InvoiceLetterInterface {
  _id: Types.ObjectId;
  tenantId: string;
  submitId: Types.ObjectId;
  invoiceId: Types.ObjectId;
  kind: LetterKind;
  /** The invoice itself can go out again: 1, 2, … */
  number: number;
  to: string | null;
  at: Date;
  chargeCents: number;
  termDay: string | null;
  byUserId: string;
  byName: string;
}

const InvoiceLetterSchema = new Schema<InvoiceLetterInterface>({
  submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
  invoiceId: { type: Schema.Types.ObjectId, ref: "Invoice", required: true },
  kind: { type: String, enum: Object.keys(LETTERS), required: true },
  number: { type: Number, required: true, min: 1 },
  to: { type: String, default: null },
  at: { type: Date, required: true },
  chargeCents: { ...centsField, default: 0 },
  termDay: { type: String, default: null },
  byUserId: { type: String, required: true },
  byName: { type: String, default: "" },
});

InvoiceLetterSchema.index({ submitId: 1 });
// Two clicks send once.
InvoiceLetterSchema.index(
  { invoiceId: 1, kind: 1, number: 1 },
  { unique: true }
);

export default defineModel<InvoiceLetterInterface>(
  "InvoiceLetter",
  "company",
  InvoiceLetterSchema
);
