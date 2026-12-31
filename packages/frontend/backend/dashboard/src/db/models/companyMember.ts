import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * Who belongs to a company, with the rights there. For the operator the
 * `User` document stays the source (`accessRights`, `montageTeamId`); read
 * and write both only through platform/companyMembers.ts.
 */
export interface CompanyMemberInterface {
  _id: Types.ObjectId;
  /** The company. */
  tenantId: string;
  /** Mongo `User._id`. */
  userId: Types.ObjectId;
  /** Vocabulary: KNOWN_ACCESS_RIGHTS. They count only in this company. */
  accessRights: string[];
  montageTeamId: Types.ObjectId | null;
  /** „Eigene Rollen“ the rights came from (builder/roles.ts). */
  roleId?: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CompanyMemberSchema = new Schema<CompanyMemberInterface>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    accessRights: { type: [String], required: true, default: [] },
    montageTeamId: { type: Schema.Types.ObjectId, ref: "Team", default: null },
    roleId: { type: String, default: null },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true }
);

CompanyMemberSchema.index({ tenantId: 1, userId: 1 }, { unique: true });
CompanyMemberSchema.index({ userId: 1 });

export default defineModel<CompanyMemberInterface>(
  "CompanyMember",
  "company",
  CompanyMemberSchema
);
