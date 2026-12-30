import { Schema } from "mongoose";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * The last offer number of a year, one document per year („offers-2027“).
 * Only counted up together with a release, in one transaction
 * (offers/offerStore.ts), so there is no gap and no number twice.
 */
export interface OfferCounterInterface {
  _id: string;
  tenantId: string;
  value: number;
}

const OfferCounterSchema = new Schema<OfferCounterInterface>({
  _id: { type: String, required: true },
  tenantId: tenantField,
  value: { type: Number, required: true, default: 0, min: 0 },
});

export default defineModel<OfferCounterInterface>(
  "OfferCounter",
  OfferCounterSchema
);
