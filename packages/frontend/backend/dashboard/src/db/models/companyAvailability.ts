import { Schema } from "mongoose";
import type { Availability } from "../../portal/availability";
import { defineModel } from "../utils/defineModel";

/** One per company, see portal/availability.ts. */
export interface CompanyAvailabilityInterface extends Availability {
  _id: string;
  tenantId: string;
  updatedAt: Date;
}

const CompanyAvailabilitySchema = new Schema<CompanyAvailabilityInterface>({
  _id: { type: String, required: true },
  week: { type: [Number], default: [] },
  exceptions: { type: [Schema.Types.Mixed], default: [] } as never,
  isShared: { type: Boolean, default: false },
  updatedAt: { type: Date, required: true },
});

export const AVAILABILITY_ID = "availability";

export default defineModel<CompanyAvailabilityInterface>(
  "CompanyAvailability",
  "company",
  CompanyAvailabilitySchema,
  "settings"
);
