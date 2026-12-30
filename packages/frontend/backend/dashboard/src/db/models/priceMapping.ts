import { Document, Schema, Types } from "mongoose";
import type { ColumnMapping, ImportDefaults } from "../../material/priceImport";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * How the price list of a dealer is read: its columns and what counts for new
 * articles. Written with each import, so that the next one is ready to go.
 */
export interface PriceMappingInterface extends Document<Types.ObjectId> {
  tenantId: string;
  /** Null: articles without a dealer. */
  partnerId: Types.ObjectId | null;
  mapping: ColumnMapping;
  defaults: ImportDefaults;
  createdAt: Date;
  updatedAt: Date;
}

const PriceMappingSchema = new Schema<PriceMappingInterface>(
  {
    tenantId: tenantField,
    partnerId: { type: Schema.Types.ObjectId, ref: "Partner", default: null },
    mapping: { type: Schema.Types.Mixed, required: true },
    defaults: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

PriceMappingSchema.index({ tenantId: 1, partnerId: 1 }, { unique: true });

export default defineModel<PriceMappingInterface>(
  "PriceMapping",
  PriceMappingSchema
);
