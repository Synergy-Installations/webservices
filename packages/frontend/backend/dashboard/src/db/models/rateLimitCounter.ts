import { Schema } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * Requests per route and time window. `_id` names route, window and a salted
 * hash of the sender, never an IP address. Mongo deletes a counter by itself
 * once its window is over.
 */
export interface RateLimitCounterInterface {
  _id: string;
  count: number;
  expiresAt: Date;
}

const RateLimitCounterSchema = new Schema<RateLimitCounterInterface>(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

RateLimitCounterSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default defineModel<RateLimitCounterInterface>(
  "RateLimitCounter",
  "company",
  RateLimitCounterSchema
);
