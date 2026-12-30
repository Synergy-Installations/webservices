import { Document, Schema, Types } from "mongoose";
import { FUNDING_LIMITS, type FundingInput } from "../../adviser/funding";
import { ADVISER_PRODUCTS } from "../../adviser/topics";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * A funding programme the office keeps for the Berater on the website.
 * Checks and names are in adviser/funding.ts.
 */
export interface FundingInterface
  extends FundingInput, Document<Types.ObjectId> {
  tenantId: string;
  createdAt: Date;
  updatedAt: Date;
}

const text = (maxlength: number) => ({
  type: String,
  required: false,
  default: "",
  trim: true,
  maxlength,
});

const FundingSchema = new Schema<FundingInterface>(
  {
    tenantId: tenantField,
    agency: text(FUNDING_LIMITS.agency),
    audience: text(FUNDING_LIMITS.audience),
    measure: text(FUNDING_LIMITS.measure),
    amount: text(FUNDING_LIMITS.amount),
    requirements: text(FUNDING_LIMITS.requirements),
    combinable: text(FUNDING_LIMITS.combinable),
    link: text(FUNDING_LIMITS.link),
    validUntil: { type: String, required: false, default: null },
    asOf: { type: String, required: true },
    products: {
      type: [{ type: String, enum: ADVISER_PRODUCTS }],
      required: true,
      default: [],
    },
    released: { type: Boolean, required: true, default: false },
  },
  { timestamps: true }
);

FundingSchema.index({ tenantId: 1, released: 1, validUntil: 1 });

export default defineModel<FundingInterface>("Funding", FundingSchema);
