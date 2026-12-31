import { Schema, Types } from "mongoose";
import {
  QUALIFICATION_KINDS,
  type QualificationKind,
} from "../../portal/guestRules";
import { defineModel } from "../utils/defineModel";

/** A licence, insurance or course of a company, with its proof. */
export interface QualificationInterface {
  _id: Types.ObjectId;
  tenantId: string;
  kind: QualificationKind;
  name: string;
  /** „YYYY-MM-DD“; null if it does not run out. */
  validUntil: string | null;
  /**
   * Only read when asked for by name („+file.bytes“). Stays with the company:
   * others learn whether something is valid, never see the proof.
   */
  file?: { name: string; type: string; bytes: Buffer } | null;
  /** The date a reminder went out for. */
  remindedFor: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const QualificationSchema = new Schema<QualificationInterface>(
  {
    kind: {
      type: String,
      enum: Object.keys(QUALIFICATION_KINDS),
      required: true,
    },
    name: { type: String, required: true, maxlength: 120 },
    validUntil: { type: String, default: null, match: /^\d{4}-\d{2}-\d{2}$/ },
    file: {
      type: new Schema(
        {
          name: { type: String, required: true },
          type: { type: String, required: true },
          bytes: { type: Buffer, required: true, select: false },
        },
        { _id: false }
      ),
      default: null,
    },
    remindedFor: { type: String, default: null },
  },
  { timestamps: true }
);

QualificationSchema.index({ tenantId: 1, kind: 1 });

export default defineModel<QualificationInterface>(
  "Qualification",
  "company",
  QualificationSchema
);
