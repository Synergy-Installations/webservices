import { Document, Schema, Types } from "mongoose";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * How often a function asked Claude in a month, and how much text went back
 * and forth. Only numbers: no content, no names, no Anfrage.
 */
export interface AiUsageInterface extends Document<Types.ObjectId> {
  tenantId: string;
  /** "2027-01", in Austrian time. */
  month: string;
  /** Key of the function (platform/features.ts). */
  feature: string;
  calls: number;
  /** Calls without a usable answer; part of `calls`. */
  failed: number;
  inputTokens: number;
  outputTokens: number;
}

const count = { type: Number, required: true, default: 0, min: 0 };

const AiUsageSchema = new Schema<AiUsageInterface>({
  tenantId: tenantField,
  month: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
  feature: { type: String, required: true },
  calls: count,
  failed: count,
  inputTokens: count,
  outputTokens: count,
});

AiUsageSchema.index({ tenantId: 1, month: 1, feature: 1 }, { unique: true });

export default defineModel<AiUsageInterface>(
  "AiUsage",
  AiUsageSchema,
  "aiusage"
);
