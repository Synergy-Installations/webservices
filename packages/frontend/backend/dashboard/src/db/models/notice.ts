import { Schema, Types } from "mongoose";
import type { Occasion } from "../../daily/notices";
import { defineModel } from "../utils/defineModel";

/**
 * One entry of „Mitteilungen“ of one person, also if it only waits for the
 * collected mail (`inDashboard: false`). Never contains what somebody wrote:
 * only that there is something new, and where.
 */
export interface NoticeInterface {
  _id: Types.ObjectId;
  tenantId: string;
  userId: Types.ObjectId;
  occasion: Occasion;
  text: string;
  path: string;
  submitId: Types.ObjectId | null;
  about: string | null;
  key: string;
  inDashboard: boolean;
  /** When it happened, or happened again. */
  at: Date;
  readAt: Date | null;
  /** When it goes into a collected mail; null: in none (any more). */
  mailAt: Date | null;
  /** The same for the phone: customers who hear of news once a week. */
  appAt: Date | null;
}

const NoticeSchema = new Schema<NoticeInterface>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  occasion: { type: String, required: true },
  text: { type: String, required: true },
  path: { type: String, required: true },
  submitId: { type: Schema.Types.ObjectId, ref: "Submit", default: null },
  about: { type: String, default: null },
  key: { type: String, required: true },
  inDashboard: { type: Boolean, required: true },
  at: { type: Date, required: true },
  readAt: { type: Date, default: null },
  mailAt: { type: Date, default: null },
  appAt: { type: Date, default: null },
});

NoticeSchema.index({ tenantId: 1, userId: 1, key: 1 }, { unique: true });
NoticeSchema.index({ tenantId: 1, userId: 1, at: -1 });
NoticeSchema.index(
  { tenantId: 1, mailAt: 1 },
  { partialFilterExpression: { mailAt: { $type: "date" } } }
);
NoticeSchema.index(
  { tenantId: 1, appAt: 1 },
  { partialFilterExpression: { appAt: { $type: "date" } } }
);
NoticeSchema.index({ tenantId: 1, at: 1 });
NoticeSchema.index({ submitId: 1 });

export default defineModel<NoticeInterface>("Notice", "company", NoticeSchema);
