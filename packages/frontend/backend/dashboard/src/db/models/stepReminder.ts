import { Document, Schema, Types } from "mongoose";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * Somebody got (or is just getting) today's reminder mail. Written before
 * the mail goes out: the index lets it happen once per person and day, even
 * if the task runs twice. Goes by itself after a month.
 */
export interface StepReminderInterface extends Document<Types.ObjectId> {
  tenantId: string;
  userId: Types.ObjectId;
  /** "YYYY-MM-DD" in Austria. */
  day: string;
  createdAt: Date;
}

const StepReminderSchema = new Schema<StepReminderInterface>({
  tenantId: tenantField,
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  day: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
});

StepReminderSchema.index({ userId: 1, day: 1 }, { unique: true });
StepReminderSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 31 * 24 * 60 * 60 }
);

export default defineModel<StepReminderInterface>(
  "StepReminder",
  StepReminderSchema
);
