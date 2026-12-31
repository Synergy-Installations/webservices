import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * A rule was set off („Regeln“). Written before it does anything: the index
 * lets each rule run once per occasion, even if a task or an event comes
 * twice. Goes with the Anfrage, and by itself after half a year.
 */
export interface AutomationRunInterface {
  _id: Types.ObjectId;
  tenantId: string;
  ruleId: string;
  /** What set it off, e.g. „offerSent:<id>“. */
  occasion: string;
  /** Null: not about one Anfrage. */
  submitId: Types.ObjectId | null;
  at: Date;
  /** held: did not run, `note` says why. */
  state: "running" | "done" | "failed" | "held";
  note: string;
  /** What each action did, in a sentence without names. */
  results: { ok: boolean; text: string }[];
}

const AutomationRunSchema = new Schema<AutomationRunInterface>({
  ruleId: { type: String, required: true },
  occasion: { type: String, required: true },
  submitId: { type: Schema.Types.ObjectId, ref: "Submit", default: null },
  at: { type: Date, required: true },
  state: {
    type: String,
    enum: ["running", "done", "failed", "held"],
    required: true,
  },
  note: { type: String, default: "" },
  results: {
    type: [
      new Schema(
        {
          ok: { type: Boolean, required: true },
          text: { type: String, required: true },
        },
        { _id: false }
      ),
    ],
    default: [],
  },
});

AutomationRunSchema.index(
  { tenantId: 1, ruleId: 1, occasion: 1 },
  { unique: true }
);
AutomationRunSchema.index({ tenantId: 1, at: -1 });
AutomationRunSchema.index({ submitId: 1 });
AutomationRunSchema.index(
  { at: 1 },
  { expireAfterSeconds: 180 * 24 * 60 * 60 }
);

export default defineModel<AutomationRunInterface>(
  "AutomationRun",
  "company",
  AutomationRunSchema
);
