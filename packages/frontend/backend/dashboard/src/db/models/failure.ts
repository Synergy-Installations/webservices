import { Document, Schema, Types } from "mongoose";
import { FAILURE_KINDS, FailureKind } from "../../closing/failureKinds";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * Something in the background did not work. What, when and for which
 * Anfrage – never an address, a name or a text. Goes by itself after 30
 * days.
 */
export interface FailureInterface extends Document<Types.ObjectId> {
  tenantId: string;
  kind: FailureKind;
  submitId: Types.ObjectId | null;
  /** Short code of the error, e.g. „EAUTH“. */
  code: string;
  createdAt: Date;
  /** When it was in a report; null: not yet. */
  reportedAt: Date | null;
}

const FailureSchema = new Schema<FailureInterface>({
  tenantId: tenantField,
  kind: { type: String, enum: Object.keys(FAILURE_KINDS), required: true },
  submitId: {
    type: Schema.Types.ObjectId,
    ref: "Submit",
    required: false,
    default: null,
  },
  code: { type: String, required: false, default: "", maxlength: 40 },
  createdAt: { type: Date, required: true, default: Date.now },
  reportedAt: { type: Date, required: false, default: null },
});

FailureSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 30 * 24 * 60 * 60 }
);
FailureSchema.index({ submitId: 1 });

export default defineModel<FailureInterface>("Failure", FailureSchema);
