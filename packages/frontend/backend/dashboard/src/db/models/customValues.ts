import { Schema, Types } from "mongoose";
import type { FieldTarget } from "../../builder/customFields";
import { defineModel } from "../utils/defineModel";

/**
 * The values of „Eigene Felder“ of one project, step, task or contact. The
 * only place for them; read and written through builder/customValueStore.ts.
 */
export interface CustomValuesInterface {
  _id: Types.ObjectId;
  tenantId: string;
  target: FieldTarget;
  /** Id of the project, step, task or contact. */
  targetId: string;
  /** The project it belongs to; null for a contact. */
  submitId: Types.ObjectId | null;
  /** By the id of the field. */
  values: Record<string, unknown>;
  updatedAt: Date;
}

const CustomValuesSchema = new Schema<CustomValuesInterface>(
  {
    target: {
      type: String,
      enum: ["project", "step", "task", "contact"],
      required: true,
    },
    targetId: { type: String, required: true },
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", default: null },
    values: { type: Schema.Types.Mixed, required: true, default: {} },
    updatedAt: { type: Date, required: true },
  },
  { minimize: false }
);

CustomValuesSchema.index(
  { tenantId: 1, target: 1, targetId: 1 },
  { unique: true }
);
CustomValuesSchema.index({ submitId: 1 });

export default defineModel<CustomValuesInterface>(
  "CustomValues",
  "company",
  CustomValuesSchema
);
