import { Schema } from "mongoose";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * Which functions are switched on, and their values: one document with a
 * fixed `_id`, like the Regelwerk (./settings.ts). Only what someone changed
 * is stored; everything else counts as the standard in the code. Read it with
 * `resolveFeatures`, never directly: it may hold functions that are gone.
 */
export interface FeatureSettingsInterface {
  _id: string;
  tenantId: string;
  features: Record<string, unknown>;
  updatedAt: Date;
}

const FeatureSettingsSchema = new Schema<FeatureSettingsInterface>({
  _id: { type: String, required: true },
  tenantId: tenantField,
  features: { type: Schema.Types.Mixed, required: true, default: {} },
  updatedAt: { type: Date, required: true },
});

export const FEATURE_SETTINGS_ID = "features";

export default defineModel<FeatureSettingsInterface>(
  "FeatureSettings",
  FeatureSettingsSchema,
  "settings"
);
