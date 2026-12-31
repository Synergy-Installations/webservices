import { Document, Schema, Types } from "mongoose";
import { WORK_LIMITS, WorkTimeInput } from "../../orders/workTime";
import { defineModel } from "../utils/defineModel";

/**
 * Hours worked for an Anfrage on one day. Rules are in orders/workTime.ts.
 * Goes with the Anfrage when it is deleted (orders/submitDeletion.ts).
 */
export interface WorkTimeInterface
  extends WorkTimeInput, Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const WorkTimeSchema = new Schema<WorkTimeInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    persons: { type: Number, required: true, min: 1, max: WORK_LIMITS.persons },
    names: { type: String, default: "", maxlength: WORK_LIMITS.names },
    from: { type: String, required: true, match: TIME },
    to: { type: String, required: true, match: TIME },
    breakMinutes: { type: Number, required: true, default: 0, min: 0 },
    km: { type: Number, required: true, default: 0, min: 0 },
    note: { type: String, default: "", maxlength: WORK_LIMITS.note },
    createdBy: { type: String, required: true },
  },
  { timestamps: true }
);

WorkTimeSchema.index({ submitId: 1, day: 1 });
// The evaluation reads a stretch of time over all projects.
WorkTimeSchema.index({ tenantId: 1, day: 1 });

export default defineModel<WorkTimeInterface>(
  "WorkTime",
  "company",
  WorkTimeSchema
);
