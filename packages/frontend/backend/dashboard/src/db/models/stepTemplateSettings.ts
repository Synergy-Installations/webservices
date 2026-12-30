import { Schema } from "mongoose";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/** Which Vorlage is the standard: one document with a fixed id. */
export interface StepTemplateSettingsInterface {
  _id: string;
  tenantId: string;
  standardKey: string | null;
}

export const STEP_TEMPLATE_SETTINGS_ID = "stepTemplates";

const StepTemplateSettingsSchema = new Schema<StepTemplateSettingsInterface>({
  _id: { type: String, required: true },
  tenantId: tenantField,
  standardKey: { type: String, required: false, default: null },
});

export default defineModel<StepTemplateSettingsInterface>(
  "StepTemplateSettings",
  StepTemplateSettingsSchema,
  "settings"
);
