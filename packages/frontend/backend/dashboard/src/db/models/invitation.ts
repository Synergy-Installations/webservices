import mongoose, { Document, Schema } from "mongoose";
import { defineModel } from "../utils/defineModel";
import {
  INVITATION_KINDS,
  INVITATION_STATUSES,
  InvitationKind,
  InvitationStatus,
} from "../../auth/invitations";

/**
 * Invitations into an Anfrage (Submit) by e-mail: one document per person
 * and Anfrage. It records who invited whom with which rights and when mails
 * went out (for the limits against mass mailing, see auth/invitations.ts).
 * The membership itself lives in `submit.members`.
 */
export interface InvitationInterface extends Document<mongoose.Types.ObjectId> {
  submitId: mongoose.Types.ObjectId;
  /** The invited user: pre-created without a login, or an existing account. */
  userUid: mongoose.Types.ObjectId;
  /** Trimmed and lower-case. */
  emailAddress: string;
  kind: InvitationKind;
  status: InvitationStatus;
  /** Rights of the last invitation. */
  rights: string[];
  invitedBy: {
    /** Clerk user id. */
    userId: string;
    /** Mongo `User._id`. */
    dbUserId: mongoose.Types.ObjectId;
  };
  /** Clerk invitation behind the sign-up link, so it can be revoked. */
  clerkInvitationId: string | null;
  /** When mails went out, oldest first (the last 30). */
  sends: Date[];
  lastSentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const InvitationSchema = new Schema<InvitationInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    userUid: { type: Schema.Types.ObjectId, ref: "User", required: true },
    emailAddress: { type: String, required: true },
    kind: { type: String, enum: INVITATION_KINDS, required: true },
    status: {
      type: String,
      enum: INVITATION_STATUSES,
      required: true,
      default: "pending",
    },
    rights: { type: [String], default: [] },
    invitedBy: {
      userId: { type: String, required: true },
      dbUserId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    },
    clerkInvitationId: { type: String, default: null },
    sends: { type: [Date], default: [] },
    lastSentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

InvitationSchema.index({ submitId: 1, userUid: 1 }, { unique: true });
InvitationSchema.index({ submitId: 1, lastSentAt: -1 });
InvitationSchema.index({ emailAddress: 1, lastSentAt: -1 });
InvitationSchema.index({ userUid: 1, status: 1 });

export default defineModel<InvitationInterface>(
  "Invitation",
  "company",
  InvitationSchema
);
