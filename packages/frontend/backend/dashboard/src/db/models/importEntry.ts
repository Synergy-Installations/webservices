import { Document, Schema, Types } from "mongoose";
import { IMPORT_TARGETS, type ImportTarget } from "../../dataImport/targets";
import { defineModel } from "../utils/defineModel";

export const ENTRY_STATES = [
  /** Written down before it is done: the way back is never missing. */
  "open",
  "done",
  "failed",
  "undone",
  /** Taken back was everything else; this stayed. */
  "kept",
] as const;

/**
 * One thing an import made or changed, with what it was before. Written
 * before the thing itself, so that after an interruption nothing is made
 * twice and everything can be taken back.
 */
export interface ImportEntryInterface extends Document<Types.ObjectId> {
  tenantId: string;
  runId: Types.ObjectId;
  /** „<table>:<row>:<target>“ */
  key: string;
  /** In the order it was done; taken back the other way. */
  order: number;
  target: ImportTarget;
  does: "create" | "change";
  /** What was planned; another one if somebody was faster. */
  plannedId: Types.ObjectId;
  docId: Types.ObjectId;
  name: string;
  /** Only the fields the import touched. */
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  state: (typeof ENTRY_STATES)[number];
  /** Why it failed or stayed. */
  reason: string | null;
  /** When it was done, by the clock of the changed document if it has one. */
  at: Date | null;
}

const ImportEntrySchema = new Schema<ImportEntryInterface>(
  {
    runId: { type: Schema.Types.ObjectId, ref: "ImportRun", required: true },
    key: { type: String, required: true },
    order: { type: Number, required: true },
    target: {
      type: String,
      enum: Object.keys(IMPORT_TARGETS),
      required: true,
    },
    does: { type: String, enum: ["create", "change"], required: true },
    plannedId: { type: Schema.Types.ObjectId, required: true },
    docId: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, default: "" },
    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
    state: { type: String, enum: ENTRY_STATES, default: "open" },
    reason: { type: String, default: null },
    at: { type: Date, default: null },
  },
  { minimize: false }
);

// One entry for each thing of each row.
ImportEntrySchema.index({ tenantId: 1, runId: 1, key: 1 }, { unique: true });
ImportEntrySchema.index({ tenantId: 1, runId: 1, state: 1, order: 1 });
ImportEntrySchema.index({ tenantId: 1, docId: 1 });

export default defineModel<ImportEntryInterface>(
  "ImportEntry",
  "company",
  ImportEntrySchema
);
