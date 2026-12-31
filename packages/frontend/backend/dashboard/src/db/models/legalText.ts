import { Schema, Types } from "mongoose";
import {
  LEGAL_KIND_KEYS,
  LEGAL_LIMITS,
  type LegalKind,
  type UsedService,
} from "../../companies/legal";
import { defineModel } from "../utils/defineModel";

/**
 * A published version of the terms, the contract about processing data, the
 * privacy notice or the list of services. Belongs to the operator; the
 * companies only read it. Never changed after publishing.
 */
export interface LegalTextInterface {
  _id: Types.ObjectId;
  tenantId: string;
  kind: LegalKind;
  label: string;
  /** „YYYY-MM-DD“ */
  validFrom: string;
  changes: string;
  text: string;
  services: UsedService[];
  /** Only read when asked for by name („+pdf.bytes“). */
  pdf?: { name: string; size: number; bytes: Buffer } | null;
  publishedAt: Date;
  /** Mongo `User._id`. */
  publishedBy: string;
}

const LegalTextSchema = new Schema<LegalTextInterface>({
  kind: { type: String, enum: LEGAL_KIND_KEYS, required: true },
  label: { type: String, required: true, maxlength: LEGAL_LIMITS.label },
  validFrom: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  changes: { type: String, default: "", maxlength: LEGAL_LIMITS.changes },
  text: { type: String, default: "", maxlength: LEGAL_LIMITS.text },
  services: {
    type: [
      new Schema<UsedService>(
        {
          name: { type: String, required: true },
          purpose: { type: String, required: true },
          place: { type: String, required: true },
        },
        { _id: false }
      ),
    ],
    default: [],
  },
  pdf: {
    type: new Schema(
      {
        name: { type: String, required: true },
        size: { type: Number, required: true },
        bytes: { type: Buffer, required: true, select: false },
      },
      { _id: false }
    ),
    default: null,
  },
  publishedAt: { type: Date, default: () => new Date() },
  publishedBy: { type: String, required: true },
});

LegalTextSchema.index({ tenantId: 1, kind: 1, publishedAt: -1 });

export default defineModel<LegalTextInterface>(
  "LegalText",
  "company",
  LegalTextSchema
);
