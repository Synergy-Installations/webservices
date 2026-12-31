import { Schema, Types } from "mongoose";
import type { InvoiceContent } from "../../closing/invoice";
import type { Company } from "../../platform/company";
import {
  ASSIGNMENT_LIMITS,
  type AssignmentSide,
} from "../../portal/guestRules";
import { INCOMING_STATES, type IncomingState } from "../../portal/settlement";
import { defineModel } from "../utils/defineModel";

/**
 * An invoice of a Subfirma, as it arrived at the company it worked for
 * (`tenantId`). A copy: whatever the Subfirma does afterwards, this is what
 * was checked and paid. Has to be kept like every invoice.
 */
export interface IncomingInvoiceInterface {
  _id: Types.ObjectId;
  tenantId: string;
  submitId: Types.ObjectId;
  assignmentId: Types.ObjectId;
  guestCompanyId: string;
  /** `Invoice._id` in the company that wrote it. */
  invoiceId: string;
  number: string;
  /** „YYYY-MM-DD“ */
  issuedOn: string;
  dueOn: string;
  content: InvoiceContent;
  issuer: Company;
  state: IncomingState;
  notes: {
    side: AssignmentSide;
    text: string;
    at: Date;
    byUserId: Types.ObjectId;
  }[];
  paidOn: string | null;
  /** Number of the Stornorechnung. */
  cancelledBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const day = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };

const IncomingInvoiceSchema = new Schema<IncomingInvoiceInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, required: true, ref: "Submit" },
    assignmentId: { type: Schema.Types.ObjectId, required: true },
    guestCompanyId: { type: String, required: true },
    invoiceId: { type: String, required: true },
    number: { type: String, required: true },
    issuedOn: { ...day, required: true },
    dueOn: { ...day, required: true },
    content: { type: Schema.Types.Mixed, required: true },
    issuer: { type: Schema.Types.Mixed, required: true },
    state: {
      type: String,
      enum: Object.keys(INCOMING_STATES),
      default: "received",
    },
    notes: {
      type: [
        new Schema(
          {
            side: { type: String, enum: ["owner", "guest"], required: true },
            text: {
              type: String,
              required: true,
              maxlength: ASSIGNMENT_LIMITS.note,
            },
            at: { type: Date, required: true },
            byUserId: { type: Schema.Types.ObjectId, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    paidOn: { ...day, default: null },
    cancelledBy: { type: String, default: null },
  },
  { timestamps: true, minimize: false }
);

// Sending twice arrives once.
IncomingInvoiceSchema.index({ tenantId: 1, invoiceId: 1 }, { unique: true });
IncomingInvoiceSchema.index({ tenantId: 1, state: 1, createdAt: -1 });
IncomingInvoiceSchema.index({ tenantId: 1, submitId: 1 });
IncomingInvoiceSchema.index({ tenantId: 1, createdAt: -1 });
IncomingInvoiceSchema.index({ assignmentId: 1 });

export default defineModel<IncomingInvoiceInterface>(
  "IncomingInvoice",
  "company",
  IncomingInvoiceSchema
);
