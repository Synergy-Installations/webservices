import { Document, Schema, Types } from "mongoose";
import type { StoredFile } from "../../auth/submitInput";
import { PAPER_KIND_KEYS, PaperKind } from "../../documents/paperKinds";
import { PAPER_LIMITS, PaperPhoto } from "../../documents/papers";
import type { PaperService } from "../../documents/serviceSheets";
import type { Release } from "../../platform/release";
import { defineModel } from "../utils/defineModel";
import { releaseSchema } from "../utils/platformSchemas";
import { storedFileSchema } from "../utils/storedFileSchema";

/**
 * One version of a paper for the site (documents/papers.ts). A released one
 * never changes; the next version is a document of its own. Goes with the
 * Anfrage when it is deleted (documents/submitDeletion.ts).
 */
export interface WorkDocumentInterface extends Document<Types.ObjectId> {
  tenantId: string;
  submitId: Types.ObjectId;
  kind: PaperKind;
  /** Only with other services than Photovoltaik. */
  services?: PaperService[];
  /** By the keys of paperKinds.ts. */
  values: Record<string, string>;
  photos: PaperPhoto[];
  questions: string[];
  revision: number;
  release: Release;
  /** Made when it was released. */
  pdf: StoredFile | null;
  createdAt: Date;
  updatedAt: Date;
}

const WorkDocumentSchema = new Schema<WorkDocumentInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    kind: { type: String, enum: PAPER_KIND_KEYS, required: true },
    services: {
      type: [
        new Schema<PaperService>(
          {
            key: { type: String, required: true, maxlength: 40 },
            name: { type: String, required: true, maxlength: 60 },
            origin: { type: String, default: "", maxlength: 40 },
          },
          { _id: false }
        ),
      ],
      // No empty list on papers for Photovoltaik.
      default: undefined,
    },
    values: { type: Schema.Types.Mixed, required: true, default: {} },
    photos: {
      type: [
        new Schema<PaperPhoto>(
          {
            file: { type: storedFileSchema, required: true },
            caption: {
              type: String,
              default: "",
              maxlength: PAPER_LIMITS.caption,
            },
            section: { type: String, required: true },
          },
          { _id: false }
        ),
      ],
      required: true,
      default: [],
    },
    questions: { type: [String], required: true, default: [] },
    revision: { type: Number, required: true, default: 1 },
    release: { type: releaseSchema, required: true },
    pdf: { type: storedFileSchema, required: false, default: null },
  },
  // Empty `values` stay an object.
  { timestamps: true, minimize: false }
);

// Two clicks on „Anlegen“ make one draft, and every version exists once.
WorkDocumentSchema.index(
  { submitId: 1, kind: 1, "release.version": 1 },
  { unique: true }
);

export default defineModel<WorkDocumentInterface>(
  "WorkDocument",
  "company",
  WorkDocumentSchema
);
