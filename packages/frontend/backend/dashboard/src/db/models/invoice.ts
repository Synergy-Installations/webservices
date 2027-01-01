import { Document, Schema, Types } from "mongoose";
import {
  Invoice,
  INVOICE_KINDS,
  INVOICE_LIMITS,
  InvoiceContent,
  InvoiceDeduction,
  InvoiceLine,
  InvoiceRef,
} from "../../closing/invoice";
import { UNITS } from "../../material/groups";
import { CUSTOMER_TYPES } from "../../offers/calculationValues";
import { defineModel } from "../utils/defineModel";
import {
  centsField,
  provenanceSchema,
  releaseSchema,
} from "../utils/platformSchemas";

/**
 * An invoice (closing/invoice.ts). Drafts go with the Anfrage when it is
 * deleted. A released one has to be kept for seven years: an Anfrage that has
 * one cannot be deleted (closing/submitDeletion.ts).
 *
 * Only for the office. Write with invoiceStore.ts, which never touches the
 * content of a released invoice.
 */
export interface InvoiceInterface
  extends
    Omit<Invoice, "_id" | "submitId" | "createdAt" | "updatedAt">,
    Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  /**
   * To a company the own one worked for (portal/settlementStore.ts):
   * `submitId` is the job there, no project of this company.
   */
  isForJob?: boolean;
  /**
   * Taken over from another program (dataImport/): with the number it got
   * there, outside of the own series, and no revenue of its own
   * (closing/evaluationData.ts). Nothing goes out unless somebody sends it.
   */
  importId?: Types.ObjectId;
  /** When it was noted as completely paid (closing/paymentStore.ts). */
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = { type: String, required: false, default: null, match: DAY };
const text = { type: String, required: false, default: "" };

const LineSchema = new Schema<InvoiceLine>(
  {
    id: { type: String, required: true },
    description: {
      type: String,
      required: true,
      maxlength: INVOICE_LIMITS.description,
    },
    detail: text,
    quantity: { type: Number, required: true },
    unit: { type: String, enum: Object.keys(UNITS), required: true },
    unitCents: { type: Number, required: false, default: null },
    price: { type: provenanceSchema, required: false, default: null },
  },
  // `id` is ours and means something else than Mongoose's virtual.
  { _id: false, id: false }
);

// Every price needs its source (platform/provenance.ts).
LineSchema.path("price").validate(function (this: InvoiceLine, value: unknown) {
  return value !== null || !this.unitCents;
}, "A price needs a source");

const DeductionSchema = new Schema<InvoiceDeduction>(
  {
    id: { type: String, required: true },
    label: { type: String, required: true },
    number: { type: String, required: true },
    day: { type: String, required: true, match: DAY },
    netCents: centsField,
    taxCents: centsField,
    invoiceId: { type: String, required: false, default: null },
  },
  { _id: false, id: false }
);

const ContentSchema = new Schema<InvoiceContent>(
  {
    kind: { type: String, enum: Object.keys(INVOICE_KINDS), required: true },
    title: { type: String, required: true },
    recipient: text,
    customerType: {
      type: String,
      enum: Object.keys(CUSTOMER_TYPES),
      required: true,
    },
    customerUid: text,
    offerNumber: text,
    serviceFrom: day,
    serviceTo: day,
    paymentDays: { type: Number, required: true, min: 0 },
    intro: text,
    note: text,
    tax: { type: Schema.Types.Mixed, required: true },
    lines: { type: [LineSchema], required: true, default: [] },
    deductions: { type: [DeductionSchema], required: true, default: [] },
  },
  { _id: false, minimize: false }
);

const ref = {
  invoiceId: { type: String, required: true },
  number: { type: String, required: true },
  day: { type: String, required: true, match: DAY },
};

const InvoiceSchema = new Schema<InvoiceInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    isForJob: { type: Boolean, required: false },
    importId: { type: Schema.Types.ObjectId, required: false },
    number: { type: String, required: false, default: null },
    issuedOn: day,
    release: { type: releaseSchema, required: true },
    content: { type: ContentSchema, required: true },
    issuer: { type: Schema.Types.Mixed, required: false, default: null },
    cancels: {
      type: new Schema(
        { ...ref, reason: { type: String, required: true } },
        { _id: false }
      ),
      required: false,
      default: null,
    },
    cancelledBy: {
      type: new Schema<InvoiceRef>(ref, { _id: false }),
      required: false,
      default: null,
    },
    pdf: {
      type: new Schema(
        {
          filePath: { type: String, required: true },
          name: { type: String, required: true },
        },
        { _id: false }
      ),
      required: false,
      default: null,
    },
    revision: { type: Number, required: true, default: 0 },
    paidAt: { type: Date, required: false, default: null },
  },
  { timestamps: true, minimize: false }
);

InvoiceSchema.index({ submitId: 1, createdAt: -1 });
InvoiceSchema.index({ tenantId: 1, issuedOn: -1 });
// „Wartet auf Freigabe“, and what a company billed others for its work.
InvoiceSchema.index({ tenantId: 1, "release.state": 1, updatedAt: -1 });
InvoiceSchema.index(
  { tenantId: 1, isForJob: 1, issuedOn: -1 },
  { partialFilterExpression: { isForJob: true } }
);
// No number is given twice.
InvoiceSchema.index(
  { tenantId: 1, number: 1 },
  { unique: true, partialFilterExpression: { number: { $type: "string" } } }
);

export default defineModel<InvoiceInterface>(
  "Invoice",
  "company",
  InvoiceSchema
);
