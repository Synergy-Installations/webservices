import { Document, Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * A file somebody has given to the assistant of the dashboard, until it lies
 * in a folder, a step or a task. Only that person sees it.
 *
 * - uploading: on its way from the browser; forgotten after a day;
 * - open: waits to be sorted, at most until `sortBefore`;
 * - placed: hangs somewhere in the Anfrage now. The entry stays, so that the
 *   conversation can still look at the file.
 */
export type AssistantUploadState = "uploading" | "open" | "placed";

export interface AssistantUploadInterface extends Document<Types.ObjectId> {
  tenantId: string;
  /** Mongo `User._id`. */
  ownerId: Types.ObjectId;
  submitId: Types.ObjectId;
  name: string;
  filePath: string;
  size: number;
  type: string;
  state: AssistantUploadState;
  /**
   * While it waits: then it goes, with the file in the storage
   * (`dropUnsorted`). Null for those from before there was a limit; they
   * stay until somebody sorts or discards them.
   */
  sortBefore: Date | null;
  /** Mongo deletes the entry then; null: never. */
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AssistantUploadSchema = new Schema<AssistantUploadInterface>(
  {
    ownerId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    submitId: { type: Schema.Types.ObjectId, required: true, ref: "Submit" },
    name: { type: String, required: true },
    filePath: { type: String, required: true },
    size: { type: Number, required: true, min: 0 },
    type: { type: String, default: "" },
    state: {
      type: String,
      required: true,
      enum: ["uploading", "open", "placed"],
    },
    sortBefore: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

AssistantUploadSchema.index({ tenantId: 1, submitId: 1, ownerId: 1, state: 1 });
AssistantUploadSchema.index({ tenantId: 1, sortBefore: 1 });
AssistantUploadSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default defineModel<AssistantUploadInterface>(
  "AssistantUpload",
  "company",
  AssistantUploadSchema,
  "assistantUploads"
);
