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
  /** Without what came from or went into the cache. */
  inputTokens: number;
  outputTokens: number;
  /** These three are missing in rows from before 2027. */
  cacheWriteTokens?: number;
  cacheReadTokens?: number;
  /** In tenths of a cent, see ai/prices.ts. */
  cost?: number;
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
  cacheWriteTokens: { type: Number, min: 0 },
  cacheReadTokens: { type: Number, min: 0 },
  cost: { type: Number, min: 0 },
});

AiUsageSchema.index({ tenantId: 1, month: 1, feature: 1 }, { unique: true });

export default defineModel<AiUsageInterface>(
  "AiUsage",
  AiUsageSchema,
  "aiusage"
);
