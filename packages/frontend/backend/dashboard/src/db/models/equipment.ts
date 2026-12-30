import { Document, Schema } from "mongoose";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/** Gerüst, Leiterlift, Kran, Anhänger: there is one of each entry. */
export interface EquipmentInterface extends Document<string> {
  tenantId: string;
  name: string;
  /** Hex colour of its mark in the calendar. */
  color: string;
  /** Inactive: stays with its appointments, but is not offered any more. */
  active: boolean;
  createdAt: Date;
}

const EquipmentSchema = new Schema<EquipmentInterface>({
  tenantId: tenantField,
  name: { type: String, required: true },
  color: { type: String, required: true },
  active: { type: Boolean, required: true, default: true },
  createdAt: { type: Date, required: true, default: Date.now },
});

EquipmentSchema.index({ tenantId: 1, name: 1 });

export default defineModel<EquipmentInterface>("Equipment", EquipmentSchema);
