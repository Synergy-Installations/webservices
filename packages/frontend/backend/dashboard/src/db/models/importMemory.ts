import { Document, Schema, Types } from "mongoose";
import type { WordAnswers } from "../../dataImport/run";
import type { FieldKey, ImportTarget } from "../../dataImport/targets";
import { defineModel } from "../utils/defineModel";

/**
 * How a company read a list last time: the next one with the same headings
 * is read the same way (dataImport/mapping.ts). No contents of the list.
 */
export interface ImportMemoryInterface extends Document<Types.ObjectId> {
  tenantId: string;
  /** The headings in a fixed order, to find the same list again. */
  shape: string;
  headings: Record<string, FieldKey>;
  targets: ImportTarget[];
  words: WordAnswers;
  updatedAt: Date;
}

const ImportMemorySchema = new Schema<ImportMemoryInterface>(
  {
    shape: { type: String, required: true },
    headings: { type: Schema.Types.Mixed, required: true },
    targets: { type: [String], required: true },
    words: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, minimize: false }
);

ImportMemorySchema.index({ tenantId: 1, shape: 1 }, { unique: true });

export default defineModel<ImportMemoryInterface>(
  "ImportMemory",
  "company",
  ImportMemorySchema
);
