import { Document, Schema, Types } from "mongoose";
import type { CheckNote } from "../../closing/weeklyCheck";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * Somebody ticked an entry of the Prüfliste or put it off. One per entry:
 * the newest word counts. The entries themselves are never stored.
 */
export interface CheckNoteInterface
  extends CheckNote, Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId | null;
  by: Types.ObjectId;
  at: Date;
}

const CheckNoteSchema = new Schema<CheckNoteInterface>({
  tenantId: tenantField,
  key: { type: String, required: true, maxlength: 200 },
  submitId: {
    type: Schema.Types.ObjectId,
    ref: "Submit",
    required: false,
    default: null,
  },
  kind: { type: String, enum: ["done", "ignore"], required: true },
  fingerprint: { type: String, required: true, maxlength: 1_000 },
  until: { type: String, required: false, default: null },
  by: { type: Schema.Types.ObjectId, ref: "User", required: true },
  at: { type: Date, required: true, default: Date.now },
});

CheckNoteSchema.index({ tenantId: 1, key: 1 }, { unique: true });
CheckNoteSchema.index({ submitId: 1 });

export default defineModel<CheckNoteInterface>("CheckNote", CheckNoteSchema);
