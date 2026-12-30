import { Document, Schema, Types } from "mongoose";
import {
  HANDOVER_GROUP_KEYS,
  HandoverFolder,
  HandoverItem,
} from "../../documents/handover";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";
import { releaseSchema } from "../utils/platformSchemas";

/**
 * The Abschlussmappe of an Anfrage, one at most. Rules are in
 * documents/handover.ts. Goes with the Anfrage when it is deleted
 * (documents/submitDeletion.ts); its files belong to steps and folders.
 */
export interface HandoverFolderInterface
  extends HandoverFolder, Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const HandoverFolderSchema = new Schema<HandoverFolderInterface>(
  {
    tenantId: tenantField,
    submitId: {
      type: Schema.Types.ObjectId,
      ref: "Submit",
      required: true,
      unique: true,
    },
    items: {
      type: [
        new Schema<HandoverItem>(
          {
            group: { type: String, enum: HANDOVER_GROUP_KEYS, required: true },
            filePath: { type: String, required: true, maxlength: 2000 },
          },
          { _id: false }
        ),
      ],
      required: true,
      default: [],
    },
    revision: { type: Number, required: true, default: 1 },
    release: { type: releaseSchema, required: true },
  },
  { timestamps: true }
);

export default defineModel<HandoverFolderInterface>(
  "HandoverFolder",
  HandoverFolderSchema
);
