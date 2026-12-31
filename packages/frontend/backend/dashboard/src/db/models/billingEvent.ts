import { Document, Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * A message of the payment service that arrived, so that each counts once.
 * Only what it was about, not what it said. Goes by itself after three
 * months; the service gives up after days.
 */
export interface BillingEventInterface extends Document<Types.ObjectId> {
  eventId: string;
  type: string;
  /** Null: about nobody we know. */
  companyId: string | null;
  /** Null: not done yet, or it failed; the service sends it again. */
  handledAt: Date | null;
  createdAt: Date;
}

const BillingEventSchema = new Schema<BillingEventInterface>(
  {
    eventId: { type: String, required: true, unique: true },
    type: { type: String, required: true },
    companyId: { type: String, default: null },
    handledAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

BillingEventSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 90 * 24 * 60 * 60 }
);

export default defineModel<BillingEventInterface>(
  "BillingEvent",
  "everyone",
  BillingEventSchema
);
