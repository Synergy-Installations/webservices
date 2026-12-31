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
  /** Signs in with the account of the company (portal/signInStore.ts). */
  viaCompany?: boolean;
  /** Has to, but never did: a member who does not get in. */
  isShutOut?: boolean;
  /**
   * Lost the account of the company. With a new one they come back by
   * themselves; whom an admin took out does not.
   */
  mayReturn?: boolean;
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
    viaCompany: { type: Boolean, required: false },
    isShutOut: { type: Boolean, required: false },
    mayReturn: { type: Boolean, required: false },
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
