import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * An own PV-Konfigurator of a company, for its questionnaires. A company can
 * have several. Read and written through pvConfigurator/configuratorStore.ts.
 */
export interface PvConfiguratorInterface {
  _id: Types.ObjectId;
  tenantId: string;
  name: string;
  /** See pvConfigurator/options.ts. */
  options: unknown;
  /** Counts every save, so that two people do not overwrite each other. */
  version: number;
  /**
   * The checked price list as JSON, like in ./pvPriceList.ts; null: none, so
   * visitors see no prices.
   */
  priceList: string | null;
  pricesAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const PvConfiguratorSchema = new Schema<PvConfiguratorInterface>(
  {
    name: { type: String, required: true },
    options: { type: Schema.Types.Mixed, required: true },
    version: { type: Number, required: true, default: 1 },
    priceList: { type: String, default: null },
    pricesAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { minimize: false }
);

PvConfiguratorSchema.index({ tenantId: 1, name: 1 });

export default defineModel<PvConfiguratorInterface>(
  "PvConfigurator",
  "company",
  PvConfiguratorSchema
);
