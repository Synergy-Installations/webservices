import { Document, Schema, Types } from "mongoose";
import type { PieceRow, PlannedRow } from "../../dataImport/plan";
import { defineModel } from "../utils/defineModel";

/**
 * Some hundred rows of a list that is taken over (ImportRun): a list with
 * 20,000 of them does not fit into one document. Goes with the import.
 */
export interface ImportPieceInterface extends Document<Types.ObjectId> {
  tenantId: string;
  runId: Types.ObjectId;
  /** `ImportTable.id` */
  table: string;
  index: number;
  rows: PieceRow[];
  /** What becomes of them, once „Übernehmen“ was clicked. */
  plan: PlannedRow[] | null;
  /** In which order the pieces are taken over. */
  order: number | null;
  isDone: boolean;
}

const ImportPieceSchema = new Schema<ImportPieceInterface>(
  {
    runId: { type: Schema.Types.ObjectId, ref: "ImportRun", required: true },
    table: { type: String, required: true },
    index: { type: Number, required: true },
    rows: { type: [Schema.Types.Mixed], default: [] } as never,
    plan: { type: Schema.Types.Mixed, default: null },
    order: { type: Number, default: null },
    isDone: { type: Boolean, default: false },
  },
  { minimize: false }
);

// The same piece is never stored twice, even if the work begins again.
ImportPieceSchema.index(
  { tenantId: 1, runId: 1, table: 1, index: 1 },
  { unique: true }
);

export default defineModel<ImportPieceInterface>(
  "ImportPiece",
  "company",
  ImportPieceSchema
);
