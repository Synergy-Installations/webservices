import { Schema, Types } from "mongoose";
import { LEGAL_KIND_KEYS, type LegalKind } from "../../companies/legal";
import { defineModel } from "../utils/defineModel";

/**
 * What a company said yes to, or was told about. Stays as proof, also when
 * the person has left.
 */
export interface LegalConsentInterface {
  _id: Types.ObjectId;
  tenantId: string;
  /** `LegalText._id` of the operator. */
  textId: string;
  kind: LegalKind;
  /** Name of the version, so that this can be read on its own. */
  label: string;
  /** The mail about it went out. */
  toldAt: Date | null;
  acceptedAt: Date | null;
  /** Mongo `User._id`, and what the person was called then. */
  acceptedBy: string | null;
  acceptedName: string;
}

const LegalConsentSchema = new Schema<LegalConsentInterface>({
  textId: { type: String, required: true },
  kind: { type: String, enum: LEGAL_KIND_KEYS, required: true },
  label: { type: String, required: true },
  toldAt: { type: Date, default: null },
  acceptedAt: { type: Date, default: null },
  acceptedBy: { type: String, default: null },
  acceptedName: { type: String, default: "" },
});

// One per company and version, however often somebody clicks.
LegalConsentSchema.index({ tenantId: 1, textId: 1 }, { unique: true });

export default defineModel<LegalConsentInterface>(
  "LegalConsent",
  "company",
  LegalConsentSchema
);
