import mongoose, { Document, Schema } from "mongoose";
import { defineModel } from "../utils/defineModel";
import {
  ACCESS_REQUEST_LIMITS,
  ACCESS_REQUEST_STATUSES,
  AccessRequestStatus,
} from "../../auth/accessRequests";

/**
 * A logged-in user's request for access to an Anfrage (Submit) they may not
 * open: one document per person and Anfrage. Asking again after a "no"
 * reuses the document (see auth/accessRequests.ts). The membership itself
 * lives in `submit.members`.
 */
export interface AccessRequestInterface extends Document<mongoose.Types.ObjectId> {
  submitId: mongoose.Types.ObjectId;
  /** The person asking: Mongo user id and Clerk id. */
  userUid: mongoose.Types.ObjectId;
  userAuthId: string;
  /** Their confirmed e-mail address, trimmed and lower-case. */
  emailAddress: string;
  /** Optional note to the people who decide. */
  message: string;
  status: AccessRequestStatus;
  /** When they asked (last time). */
  requestedAt: Date;
  /** Rights given on confirmation. */
  rights: string[];
  decidedAt: Date | null;
  decidedBy: {
    /** Clerk user id. */
    userId: string;
    /** Mongo `User._id`. */
    dbUserId: mongoose.Types.ObjectId;
  } | null;
  /** How many people the mail about the request reached. */
  notified: number;
  createdAt: Date;
  updatedAt: Date;
}

const AccessRequestSchema = new Schema<AccessRequestInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
    userUid: { type: Schema.Types.ObjectId, ref: "User", required: true },
    userAuthId: { type: String, required: true },
    emailAddress: { type: String, required: true },
    message: {
      type: String,
      default: "",
      maxlength: ACCESS_REQUEST_LIMITS.messageMaxLength,
    },
    status: {
      type: String,
      enum: ACCESS_REQUEST_STATUSES,
      required: true,
      default: "pending",
    },
    requestedAt: { type: Date, required: true, default: Date.now },
    rights: { type: [String], default: [] },
    decidedAt: { type: Date, default: null },
    decidedBy: {
      type: new Schema(
        {
          userId: { type: String, required: true },
          dbUserId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
          },
        },
        { _id: false }
      ),
      default: null,
    },
    notified: { type: Number, default: 0 },
  },
  { timestamps: true }
);

AccessRequestSchema.index({ submitId: 1, userUid: 1 }, { unique: true });
AccessRequestSchema.index({ status: 1, requestedAt: -1 });
AccessRequestSchema.index({ userUid: 1, status: 1 });

export default defineModel<AccessRequestInterface>(
  "AccessRequest",
  "company",
  AccessRequestSchema
);
