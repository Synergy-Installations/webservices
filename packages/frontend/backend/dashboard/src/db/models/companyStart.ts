import { Schema } from "mongoose";
import { defineModel } from "../utils/defineModel";

/** „So geht’s los“: what cannot be read off the company itself. */
export interface CompanyStartInterface {
  _id: string;
  tenantId: string;
  /** Clicked away for everybody in the company. */
  dismissedAt: Date | null;
}

const CompanyStartSchema = new Schema<CompanyStartInterface>({
  _id: { type: String, required: true },
  dismissedAt: { type: Date, default: null },
});

export const COMPANY_START_ID = "start";

export default defineModel<CompanyStartInterface>(
  "CompanyStart",
  "company",
  CompanyStartSchema,
  "settings"
);
