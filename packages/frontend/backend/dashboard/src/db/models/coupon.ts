import { Document, Schema, Types } from "mongoose";
import type { CouponInput } from "../../billing/coupons";
import type { GatewayMode } from "../../billing/subscriptionRules";
import { defineModel } from "../utils/defineModel";

/**
 * A voucher of the operator. Belongs to everyone; a company only learns
 * about the code it types (billing/couponStore.ts).
 */
export interface CouponDocument extends CouponInput, Document<Types.ObjectId> {
  used: number;
  retiredAt: Date | null;
  /** The same at the payment service. */
  stored: { mode: GatewayMode; couponId: string }[];
  createdAt: Date;
}

const CouponSchema = new Schema<CouponDocument>(
  {
    code: { type: String, required: true, unique: true },
    percent: { type: Number, default: null },
    cents: { type: Number, default: null },
    months: { type: Number, default: null },
    lastDay: { type: String, default: null },
    mostUses: { type: Number, default: null },
    used: { type: Number, required: true, default: 0, min: 0 },
    retiredAt: { type: Date, default: null },
    stored: {
      type: [
        new Schema(
          {
            mode: { type: String, required: true },
            couponId: { type: String, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  { timestamps: true }
);

export default defineModel<CouponDocument>("Coupon", "everyone", CouponSchema);
