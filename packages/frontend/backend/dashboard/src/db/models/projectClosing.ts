import { Document, Schema, Types } from "mongoose";
import { CLOSING_LIMITS, ClosingEntry } from "../../closing/closing";
import { ComparisonDecision, DECISION_LIMITS } from "../../closing/comparison";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * The closing of an Anfrage, one document each: when it was closed or opened
 * again and what the office decided about the differences between offer and
 * work. Rules are in closing/. Goes with the Anfrage when it is deleted.
 */
export interface ProjectClosingInterface extends Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  /** The last one says whether it is closed; none is ever removed. */
  entries: ClosingEntry[];
  /** For queries: the time of the last closing, null while it is open. */
  closedAt: Date | null;
  decisions: ComparisonDecision[];
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

const EntrySchema = new Schema<ClosingEntry>(
  {
    action: { type: String, enum: ["close", "reopen"], required: true },
    at: { type: Date, required: true },
    by: { type: String, required: true },
    reason: { type: String, default: "", maxlength: CLOSING_LIMITS.reason },
    missing: { type: [String], required: true, default: [] },
  },
  { _id: false }
);

const DecisionSchema = new Schema<ComparisonDecision>(
  {
    key: { type: String, required: true },
    choice: { type: String, enum: ["actual", "offered"], required: true },
    reason: { type: String, required: true, maxlength: DECISION_LIMITS.reason },
    basis: { type: String, required: true },
    by: { type: String, required: true },
    at: { type: Date, required: true },
  },
  { _id: false }
);

const ProjectClosingSchema = new Schema<ProjectClosingInterface>(
  {
    tenantId: tenantField,
    submitId: {
      type: Schema.Types.ObjectId,
      ref: "Submit",
      required: true,
      unique: true,
    },
    entries: { type: [EntrySchema], required: true, default: [] },
    closedAt: { type: Date, required: false, default: null },
    decisions: { type: [DecisionSchema], required: true, default: [] },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true }
);

export default defineModel<ProjectClosingInterface>(
  "ProjectClosing",
  ProjectClosingSchema
);
