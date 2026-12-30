import { Schema } from "mongoose";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * The last invoice number of a year, one document per year
 * („invoices-2027“). The law wants the numbers without a gap: only counted up
 * in the same transaction that releases the invoice (closing/invoiceStore.ts),
 * and no released invoice is ever deleted.
 */
export interface InvoiceCounterInterface {
  _id: string;
  tenantId: string;
  value: number;
}

const InvoiceCounterSchema = new Schema<InvoiceCounterInterface>({
  _id: { type: String, required: true },
  tenantId: tenantField,
  value: { type: Number, required: true, default: 0, min: 0 },
});

export default defineModel<InvoiceCounterInterface>(
  "InvoiceCounter",
  InvoiceCounterSchema
);
