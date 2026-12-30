import { Document, Schema, Types } from "mongoose";
import {
  EXTRA_LIMITS,
  EXTRA_STATES,
  ExtraService,
} from "../../orders/extraServices";
import { WORK_LIMITS } from "../../orders/workTime";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";
import { centsField, provenanceFields } from "../utils/platformSchemas";
import { storedFileSchema } from "../utils/storedFileSchema";

/**
 * A Zusatzleistung of an Anfrage. Rules are in orders/extraServices.ts. Goes
 * with the Anfrage when it is deleted (orders/submitDeletion.ts).
 */
export interface ExtraServiceInterface
  extends Omit<ExtraService, "_id">, Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ExtraServiceSchema = new Schema<ExtraServiceInterface>(
  {
    tenantId: tenantField,
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    what: { type: String, required: true, maxlength: EXTRA_LIMITS.what },
    persons: { type: Number, required: true, min: 1, max: WORK_LIMITS.persons },
    hours: { type: Number, required: true, min: 0, max: EXTRA_LIMITS.hours },
    material: { type: String, default: "", maxlength: EXTRA_LIMITS.material },
    km: { type: Number, required: true, default: 0, min: 0 },
    performedBy: {
      type: String,
      default: "",
      maxlength: EXTRA_LIMITS.performedBy,
    },
    photos: { type: [storedFileSchema], required: true, default: [] },
    createdBy: { type: String, required: true },
    state: {
      type: String,
      enum: Object.keys(EXTRA_STATES),
      required: true,
      default: "open",
    },
    reason: { type: String, default: "", maxlength: EXTRA_LIMITS.reason },
    price: {
      type: new Schema(
        { cents: { ...centsField, min: 0 }, ...provenanceFields },
        { _id: false }
      ),
      required: false,
      default: null,
    },
    sharedAt: { type: Date, required: false, default: null },
    confirmed: {
      type: new Schema(
        {
          userId: { type: String, required: true },
          name: { type: String, default: "" },
          at: { type: Date, required: true },
        },
        { _id: false }
      ),
      required: false,
      default: null,
    },
  },
  { timestamps: true }
);

ExtraServiceSchema.index({ submitId: 1, day: 1 });

export default defineModel<ExtraServiceInterface>(
  "ExtraService",
  ExtraServiceSchema
);
