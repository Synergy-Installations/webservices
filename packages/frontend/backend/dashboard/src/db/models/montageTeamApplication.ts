import mongoose, { Document, Schema } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * A logged-in user's request to be registered as a Montageteam (installer
 * company / crew). An admin approves it — either creating a new Team or
 * attaching the user to an existing one — which sets `User.montageTeamId`.
 */
export type MontageTeamApplicationStatus = "pending" | "approved" | "rejected";

export interface MontageTeamApplicationInterface extends Document<string> {
  userId: string; // Clerk user id
  dbUserId: mongoose.Types.ObjectId; // Mongo User
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  memberCount?: number;
  note?: string;
  /** Components the team can install (funnel option uids). */
  capabilities: string[];
  status: MontageTeamApplicationStatus;
  teamId?: mongoose.Types.ObjectId | null; // set on approval
  reviewedBy?: string | null; // Clerk user id of the admin
  reviewedAt?: Date | null;
  reviewNote?: string | null;
  createdAt: Date;
}

const MontageTeamApplicationSchema =
  new Schema<MontageTeamApplicationInterface>({
    userId: { type: String, required: true },
    dbUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    companyName: { type: String, required: true, trim: true, maxlength: 200 },
    contactName: { type: String, required: true, trim: true, maxlength: 200 },
    email: { type: String, required: true, trim: true, maxlength: 200 },
    phone: { type: String, required: true, trim: true, maxlength: 50 },
    memberCount: { type: Number, required: false, min: 1, max: 100 },
    note: { type: String, required: false, trim: true, maxlength: 2000 },
    capabilities: { type: [String], required: true, default: [] },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      required: true,
      default: "pending",
    },
    teamId: { type: Schema.Types.ObjectId, ref: "Team", default: null },
    reviewedBy: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: null, maxlength: 2000 },
    createdAt: { type: Date, default: Date.now, required: true },
  });

// At most one open application per user and company.
MontageTeamApplicationSchema.index(
  { tenantId: 1, userId: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);
MontageTeamApplicationSchema.index({ status: 1, createdAt: -1 });

export default defineModel<MontageTeamApplicationInterface>(
  "MontageTeamApplication",
  "company",
  MontageTeamApplicationSchema
);
