import { Schema, Types } from "mongoose";
import type { BlockKind } from "../../processes/blocks";
import { STEP_STATES, type StepState, type Undo } from "../../processes/run";
import { defineModel } from "../utils/defineModel";

/** One thing that was done, by an action or by the assistant. */
export interface ProcessDeed {
  /** What it is about: the same thing is never done twice. */
  key: string;
  text: string;
  /** In one sentence, by the assistant. */
  why: string;
  at: Date;
  /** How to take it back; null: it cannot be. */
  undo: Undo | null;
  undoneAt: Date | null;
}

/**
 * What an „Ablauf“ did at one block. Written before anything is done: the
 * index lets each block run once, even if the program stops in the middle or
 * two are at it. Goes with the Anfrage.
 */
export interface ProcessStepInterface {
  _id: Types.ObjectId;
  tenantId: string;
  runId: Types.ObjectId;
  blockId: string;
  processId: string;
  submitId: Types.ObjectId | null;
  kind: BlockKind;
  state: StepState;
  tries: number;
  at: Date;
  endedAt: Date | null;
  /** What came out of it, in a sentence. */
  text: string;
  deeds: ProcessDeed[];
  /** In tenths of a cent. */
  cost: number;
}

const ProcessStepSchema = new Schema<ProcessStepInterface>({
  runId: { type: Schema.Types.ObjectId, ref: "ProcessRun", required: true },
  blockId: { type: String, required: true },
  processId: { type: String, required: true },
  submitId: { type: Schema.Types.ObjectId, ref: "Submit", default: null },
  kind: { type: String, required: true },
  state: { type: String, enum: Object.keys(STEP_STATES), required: true },
  tries: { type: Number, default: 1 },
  at: { type: Date, required: true },
  endedAt: { type: Date, default: null },
  text: { type: String, default: "" },
  deeds: {
    type: [
      new Schema(
        {
          key: { type: String, required: true },
          text: { type: String, default: "" },
          why: { type: String, default: "" },
          at: { type: Date, required: true },
          undo: { type: Schema.Types.Mixed, default: null },
          undoneAt: { type: Date, default: null },
        },
        { _id: false }
      ),
    ],
    default: [],
  },
  cost: { type: Number, default: 0 },
});

ProcessStepSchema.index(
  { tenantId: 1, runId: 1, blockId: 1 },
  { unique: true }
);
ProcessStepSchema.index({ tenantId: 1, at: -1 });
ProcessStepSchema.index({ submitId: 1 });
// Longer than a run may wait.
ProcessStepSchema.index({ at: 1 }, { expireAfterSeconds: 550 * 24 * 60 * 60 });

export default defineModel<ProcessStepInterface>(
  "ProcessStep",
  "company",
  ProcessStepSchema,
  "processSteps"
);
