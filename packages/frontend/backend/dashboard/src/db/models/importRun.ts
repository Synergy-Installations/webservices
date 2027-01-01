import { Document, Schema, Types } from "mongoose";
import type {
  ImportFile,
  ImportReading,
  ImportTable,
  RowCounts,
  RunState,
  TargetCounts,
} from "../../dataImport/run";
import { RUN_STATES } from "../../dataImport/run";
import { defineModel } from "../utils/defineModel";

/**
 * „Importieren“: one go of taking over lists (dataImport/). Its rows are in
 * ImportPiece, what it made and changed in ImportEntry. After the time the
 * company set, the file, the rows and the entries go; the numbers stay.
 */
export interface ImportRunInterface extends Document<Types.ObjectId> {
  tenantId: string;
  state: RunState;
  createdBy: Types.ObjectId;
  files: ImportFile[];
  tables: ImportTable[];
  readings: ImportReading[];
  problems: { name: string; reason: string }[];
  rows: RowCounts | null;
  counts: TargetCounts;
  /** Rows that were planned but could not be taken over. */
  failed: number;
  progress: { done: number; total: number } | null;
  /** „Übernehmen“: the plan is stored in the pieces. */
  isPlanned: boolean;
  /** When taking back: also what somebody has changed since. */
  undoChanged: boolean;
  /** What stayed when it was taken back. */
  kept: number;
  appliedAt: Date | null;
  undoneAt: Date | null;
  undoneBy: Types.ObjectId | null;
  /** Then the file, the rows and the way back go. */
  keptUntil: Date;
  isTidied: boolean;
  problem: string | null;
  /** Somebody is at it until then. */
  busyUntil: Date | null;
  /** Tries of the piece that is next. */
  tries: number;
  /** Counts up when the mapping or a row changes. */
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

const person = { type: Schema.Types.ObjectId, ref: "User" };

const ImportRunSchema = new Schema<ImportRunInterface>(
  {
    state: {
      type: String,
      enum: Object.keys(RUN_STATES),
      required: true,
      default: "uploading",
    },
    createdBy: { ...person, required: true },
    files: {
      type: [
        new Schema<ImportFile>(
          {
            name: { type: String, required: true },
            // Empty once it is gone before the rest.
            filePath: { type: String, default: "" },
            bytes: { type: Number, required: true },
            isOpened: { type: Boolean, default: false },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    // Checked by parseMapping and parseOptions, only written as a whole.
    tables: { type: [Schema.Types.Mixed], default: [] } as never,
    readings: { type: [Schema.Types.Mixed], default: [] } as never,
    problems: { type: [Schema.Types.Mixed], default: [] } as never,
    rows: { type: Schema.Types.Mixed, default: null },
    counts: { type: Schema.Types.Mixed, default: {} },
    failed: { type: Number, default: 0 },
    progress: { type: Schema.Types.Mixed, default: null },
    isPlanned: { type: Boolean, default: false },
    undoChanged: { type: Boolean, default: false },
    kept: { type: Number, default: 0 },
    appliedAt: { type: Date, default: null },
    undoneAt: { type: Date, default: null },
    undoneBy: { ...person, default: null },
    keptUntil: { type: Date, required: true },
    isTidied: { type: Boolean, default: false },
    problem: { type: String, default: null },
    busyUntil: { type: Date, default: null },
    tries: { type: Number, default: 0 },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true, minimize: false }
);

ImportRunSchema.index({ tenantId: 1, createdAt: -1 });
// For the background: where is something left?
ImportRunSchema.index({ state: 1, keptUntil: 1 });

export default defineModel<ImportRunInterface>(
  "ImportRun",
  "company",
  ImportRunSchema
);
