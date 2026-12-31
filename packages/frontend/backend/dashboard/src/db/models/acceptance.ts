import { Schema, Types } from "mongoose";
import {
  ACCEPTANCE_LIMITS,
  ACCEPTANCE_RESULTS,
  type AcceptanceInput,
  type Defect,
} from "../../documents/acceptance";
import { defineModel } from "../utils/defineModel";
import { storedFileSchema } from "../utils/storedFileSchema";

/** An Abnahmeprotokoll; once it is signed it stays as it is. */
export interface AcceptanceInterface extends AcceptanceInput {
  _id: Types.ObjectId;
  tenantId: string;
  submitId: Types.ObjectId;
  revision: number;
  /** Mongo `User._id`. */
  createdBy: string;
  signedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const text = (maxlength: number) => ({ type: String, default: "", maxlength });

const DefectSchema = new Schema<Defect>(
  {
    id: { type: String, required: true, maxlength: 32 },
    text: {
      type: String,
      required: true,
      maxlength: ACCEPTANCE_LIMITS.defect,
    },
    dueDate: { type: String, required: false, default: null },
    photos: { type: [storedFileSchema], required: true, default: [] },
  },
  { _id: false }
);

const AcceptanceSchema = new Schema<AcceptanceInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    place: text(ACCEPTANCE_LIMITS.place),
    people: text(ACCEPTANCE_LIMITS.people),
    scope: text(ACCEPTANCE_LIMITS.scope),
    result: {
      type: String,
      enum: [...Object.keys(ACCEPTANCE_RESULTS), null],
      required: false,
      default: null,
    },
    remarks: text(ACCEPTANCE_LIMITS.remarks),
    defects: { type: [DefectSchema], required: true, default: [] },
    revision: { type: Number, required: true, default: 1 },
    createdBy: { type: String, required: true },
    signedAt: { type: Date, required: false, default: null },
  },
  { timestamps: true }
);

AcceptanceSchema.index({ submitId: 1, createdAt: -1 });

export default defineModel<AcceptanceInterface>(
  "Acceptance",
  "company",
  AcceptanceSchema
);
