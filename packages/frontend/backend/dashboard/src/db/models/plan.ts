import { Document, Schema, Types } from "mongoose";
import type { GatewayMode } from "../../billing/subscriptionRules";
import type { BillingInterval, PlanInput } from "../../billing/plans";
import { ROOM_KEYS } from "../../billing/rooms";
import { defineModel } from "../utils/defineModel";

/** A price at the payment service. It never changes there: a new amount is a new one. */
export interface StoredPrice {
  /** Test and live have nothing in common. */
  mode: GatewayMode;
  slot: "base" | "person";
  interval: BillingInterval;
  cents: number;
  priceId: string;
}

/**
 * A plan of the operator. Belongs to everyone: companies choose from the
 * visible ones (billing/planStore.ts leaves the others out), only the
 * operator changes them.
 */
export interface PlanDocument extends PlanInput, Document<Types.ObjectId> {
  retiredAt: Date | null;
  prices: StoredPrice[];
  createdAt: Date;
  updatedAt: Date;
}

const cents = { type: Number, default: null, min: 0 };
const most = { type: Number, default: null, min: 0 };

const PlanSchema = new Schema<PlanDocument>(
  {
    name: { type: String, required: true, maxlength: 60 },
    description: { type: String, default: "", maxlength: 300 },
    points: { type: [String], default: [] },
    monthCents: cents,
    yearCents: cents,
    personMonthCents: cents,
    personYearCents: cents,
    trialDays: { type: Number, default: 0, min: 0 },
    limits: {
      type: new Schema(
        {
          ...Object.fromEntries(ROOM_KEYS.map((room) => [room, most])),
          ownDomain: { type: Boolean, default: false },
          singleSignOn: { type: Boolean, default: false },
        },
        { _id: false }
      ),
      required: true,
    },
    // Null: every function. An empty list would be none at all.
    features: { type: [String], default: null },
    kinds: { type: [String], required: true },
    visible: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    retiredAt: { type: Date, default: null },
    prices: {
      type: [
        new Schema<StoredPrice>(
          {
            mode: { type: String, required: true },
            slot: { type: String, required: true },
            interval: { type: String, required: true },
            cents: { type: Number, required: true },
            priceId: { type: String, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  { timestamps: true }
);

export default defineModel<PlanDocument>("Plan", "everyone", PlanSchema);
