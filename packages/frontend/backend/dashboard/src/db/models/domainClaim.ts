import { Schema, Types } from "mongoose";
import type { DomainFacts } from "../../companies/domains";
import { defineModel } from "../utils/defineModel";

/**
 * An own domain a company wants to use, with everything needed to set it up.
 * Several companies may claim the same one: only the one that proves it may
 * change its DNS gets it, and only then it stands in `Company.domains`,
 * where it exists once.
 */
export interface DomainClaimInterface extends DomainFacts {
  _id: Types.ObjectId;
  tenantId: string;
  /** Stands in our project at the hosting, so it has to go there as well. */
  isAdded: boolean;
  /** Id of the domain at Clerk, to take it away again. */
  loginId: string | null;
  /** Mongo `User._id`. */
  createdBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const pair = new Schema(
  {
    host: { type: String, required: true },
    value: { type: String, required: true },
  },
  { _id: false }
);

const DomainClaimSchema = new Schema<DomainClaimInterface>(
  {
    host: { type: String, required: true, lowercase: true, maxlength: 253 },
    purposes: {
      website: { type: Boolean, default: false },
      dashboard: { type: Boolean, default: false },
    },
    token: { type: String, required: true },
    target: { type: String, default: "" },
    hostingProof: { type: pair, default: null },
    login: { type: [pair], default: [] },
    isAdded: { type: Boolean, default: false },
    loginId: { type: String, default: null },
    done: {
      proof: { type: Boolean, default: false },
      pointing: { type: Boolean, default: false },
      hosting: { type: Boolean, default: false },
      login: { type: Boolean, default: false },
    },
    checkedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

DomainClaimSchema.index({ tenantId: 1, host: 1 }, { unique: true });

export default defineModel<DomainClaimInterface>(
  "DomainClaim",
  "company",
  DomainClaimSchema
);
