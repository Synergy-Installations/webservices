import mongoose, { Document, Schema } from "mongoose";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * One document for each day a piece of equipment is taken, like
 * TeamDayOccupancy for the teams: the unique index makes it impossible to
 * give it to two appointments on the same day.
 */
export interface EquipmentDayInterface extends Document<string> {
  tenantId: string;
  equipmentId: mongoose.Types.ObjectId;
  dateKey: string; // "YYYY-MM-DD" in Europe/Vienna
  bookingId: mongoose.Types.ObjectId;
  submitId: mongoose.Types.ObjectId;
  /** Only while the appointment is reserved. */
  expiresAt?: Date;
}

const EquipmentDaySchema = new Schema<EquipmentDayInterface>({
  tenantId: tenantField,
  equipmentId: {
    type: Schema.Types.ObjectId,
    ref: "Equipment",
    required: true,
  },
  dateKey: { type: String, required: true },
  bookingId: { type: Schema.Types.ObjectId, ref: "Booking", required: true },
  submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
  expiresAt: { type: Date, required: false },
});

EquipmentDaySchema.index({ equipmentId: 1, dateKey: 1 }, { unique: true });
EquipmentDaySchema.index(
  { expiresAt: 1 },
  {
    expireAfterSeconds: 0,
    partialFilterExpression: { expiresAt: { $exists: true } },
  }
);
EquipmentDaySchema.index({ bookingId: 1 });
EquipmentDaySchema.index({ submitId: 1 });

export default defineModel<EquipmentDayInterface>(
  "EquipmentDay",
  EquipmentDaySchema
);
