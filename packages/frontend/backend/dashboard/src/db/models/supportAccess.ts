import { Schema, Types } from "mongoose";
import type { SupportLevel } from "../../companies/supportRules";
import { defineModel } from "../utils/defineModel";

/**
 * A company lets the operator into its area until a moment („Zugang für
 * Hilfe“). At most one runs at a time: a new one ends the one before. Old
 * ones stay, so that the company can see them later.
 */
export interface SupportAccessInterface {
  _id: Types.ObjectId;
  tenantId: string;
  level: SupportLevel;
  until: Date;
  endedAt: Date | null;
  /** Mongo `User._id` of the admin of the company. */
  grantedBy: Types.ObjectId;
  /**
   * When which area or project was last written into the protocol, by
   * person: „<user>:<area>“.
   */
  visits: Record<string, Date>;
  createdAt: Date;
  updatedAt: Date;
}

const SupportAccessSchema = new Schema<SupportAccessInterface>(
  {
    level: { type: String, enum: ["read", "write"], required: true },
    until: { type: Date, required: true },
    endedAt: { type: Date, default: null },
    grantedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    visits: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, minimize: false }
);

SupportAccessSchema.index({ tenantId: 1, until: -1 });
// Which companies let somebody in right now?
SupportAccessSchema.index({ until: 1 });

export default defineModel<SupportAccessInterface>(
  "SupportAccess",
  "company",
  SupportAccessSchema
);
