import { Document, Schema, Types } from "mongoose";
import {
  FILE_ACCESS_ACTIONS,
  type FileAccessAction,
} from "../../storage/fileAccess";
import { defineModel } from "../utils/defineModel";

/**
 * Who opened which file of an Anfrage: one entry per person, file, action and
 * day, with the number of times. MongoDB deletes it 90 days after the last
 * time (`expiresAt`).
 */
export interface FileAccessInterface extends Document<Types.ObjectId> {
  tenantId: string;
  /** null: a file of the contact form, which belongs to no Anfrage. */
  submitId: Types.ObjectId | null;
  /** Mongo `User._id`. */
  dbUserId: Types.ObjectId;
  /** SubmitFileKind, or the kind of another area. */
  kind: string;
  /** Step, chat or vault; null for the answers of the questionnaire. */
  itemId: Types.ObjectId | null;
  filePath: string;
  fileName: string;
  action: FileAccessAction;
  /** "2027-01-04", in Austrian time. */
  day: string;
  count: number;
  firstAt: Date;
  lastAt: Date;
  expiresAt: Date;
}

const FileAccessSchema = new Schema<FileAccessInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, default: null, ref: "Submit" },
    dbUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    kind: { type: String, required: true },
    itemId: { type: Schema.Types.ObjectId, default: null },
    filePath: { type: String, required: true },
    fileName: { type: String, required: true },
    action: { type: String, enum: FILE_ACCESS_ACTIONS, required: true },
    day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    count: { type: Number, required: true, default: 0, min: 0 },
    firstAt: { type: Date, required: true },
    lastAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

FileAccessSchema.index(
  { submitId: 1, filePath: 1, dbUserId: 1, action: 1, day: 1 },
  { unique: true }
);
// The log, the newest first.
FileAccessSchema.index({ tenantId: 1, _id: -1 });
FileAccessSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default defineModel<FileAccessInterface>(
  "FileAccess",
  "company",
  FileAccessSchema,
  "fileaccesses"
);
