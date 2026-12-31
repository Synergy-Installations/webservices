import { Document, Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * A file nobody needs any more, until the nightly run has taken it out of
 * the storage (storage/fileRemoval.ts). It outlives the Anfrage on purpose:
 * the promise to delete the file holds without it.
 */
export interface FileRemovalInterface extends Document<Types.ObjectId> {
  tenantId: string;
  /** Without a slash in front. */
  filePath: string;
  askedAt: Date;
}

const FileRemovalSchema = new Schema<FileRemovalInterface>(
  {
    filePath: { type: String, required: true, maxlength: 2000 },
    askedAt: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false }
);

FileRemovalSchema.index({ tenantId: 1, filePath: 1 }, { unique: true });

export default defineModel<FileRemovalInterface>(
  "FileRemoval",
  "company",
  FileRemovalSchema
);
