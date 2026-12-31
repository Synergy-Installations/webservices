import { Schema } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * What a company set up for itself: menu, own fields, roles, texts, rules.
 * One document per part with a fixed `_id` („setup-menu“), next to the other
 * settings. Never read it directly: every part has its own reader for what
 * is outdated in here (builder/setupParts.ts).
 */
export interface CompanySetupInterface {
  _id: string;
  tenantId: string;
  value: unknown;
  /** Goes up with every save. */
  version: number;
  updatedAt: Date;
}

const CompanySetupSchema = new Schema<CompanySetupInterface>(
  {
    _id: { type: String, required: true },
    value: { type: Schema.Types.Mixed, required: false, default: null },
    version: { type: Number, required: true, min: 1 },
    updatedAt: { type: Date, required: true },
  },
  // Empty lists and objects are answers too: „nothing hidden“.
  { minimize: false }
);

export default defineModel<CompanySetupInterface>(
  "CompanySetup",
  "company",
  CompanySetupSchema,
  "settings"
);
