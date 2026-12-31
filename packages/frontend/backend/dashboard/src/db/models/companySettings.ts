import { Schema } from "mongoose";
import { COMPANY_FIELDS, Company, CompanyField } from "../../platform/company";
import { defineModel } from "../utils/defineModel";

/**
 * Data of the company for letterhead and footer of PDFs: one document with a
 * fixed `_id`, like the Regelwerk (./settings.ts).
 */
export interface CompanySettingsInterface extends Company {
  _id: string;
  tenantId: string;
  updatedAt: Date;
}

const text = { type: String, required: false, default: "" };

const CompanySettingsSchema = new Schema<CompanySettingsInterface>({
  _id: { type: String, required: true },
  updatedAt: { type: Date, required: true },
  ...(Object.fromEntries(
    Object.keys(COMPANY_FIELDS).map((field) => [field, text])
  ) as Record<CompanyField, typeof text>),
});

export const COMPANY_SETTINGS_ID = "company";

export default defineModel<CompanySettingsInterface>(
  "CompanySettings",
  "company",
  CompanySettingsSchema,
  "settings"
);
