import { Schema, Types } from "mongoose";
import {
  ASSIGNMENT_LEVELS,
  ASSIGNMENT_LIMITS,
  ASSIGNMENT_STATES,
  type AssignmentLevel,
  type AssignmentSide,
  type AssignmentState,
  QUALIFICATION_KINDS,
  type QualificationKind,
} from "../../portal/guestRules";
import { defineModel } from "../utils/defineModel";

/**
 * One company takes part in one project of another: it does a job there, or
 * it is the customer (portal/customerCompany.ts). The document belongs to the
 * company whose project it is (`tenantId`); the guest company reads it
 * through portal/guestJobs.ts and nowhere else.
 */
export interface GuestAssignmentInterface {
  _id: Types.ObjectId;
  tenantId: string;
  submitId: Types.ObjectId;
  kind: "job" | "customer";
  /** Null until an admin of the guest company took the offer up. */
  guestCompanyId: string | null;
  /** Who may take it up while it belongs to no company. Lower case. */
  emailAddress: string;
  /** All a company sees of the project before it accepts. */
  scope: string;
  /** „YYYY-MM-DD“ */
  from: string;
  to: string;
  level: AssignmentLevel;
  /** Steps and folders its people get into. */
  stepIds: Types.ObjectId[];
  vaultIds: Types.ObjectId[];
  /** What the company needs to have, checked when it accepts. */
  requirements: QualificationKind[];
  /** Agreed amount for the whole job, in cents. */
  amountCents: number | null;
  state: AssignmentState;
  notes: {
    side: AssignmentSide;
    text: string;
    at: Date;
    byUserId: Types.ObjectId;
  }[];
  /** Its people in the project. Kept after the end: who was there. */
  people: { userId: Types.ObjectId; since: Date }[];
  /** Taken out by the company whose project it is: stays out. */
  keptOut: Types.ObjectId[];
  /** Of a customer, for its own books. */
  projectNumber: string;
  costCentre: string;
  /** Of a customer: who agreed while a second person is still needed. */
  approvals: {
    ref: string;
    byUserId: Types.ObjectId;
    name: string;
    at: Date;
  }[];
  acceptedAt: Date | null;
  endedAt: Date | null;
  endedBy: AssignmentSide | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const day = { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ };
const SIDES = ["owner", "guest"];

const GuestAssignmentSchema = new Schema<GuestAssignmentInterface>(
  {
    submitId: { type: Schema.Types.ObjectId, required: true, ref: "Submit" },
    kind: { type: String, enum: ["job", "customer"], default: "job" },
    guestCompanyId: { type: String, default: null },
    // Empty for a company that is known already.
    emailAddress: {
      type: String,
      default: "",
      lowercase: true,
      required: function (this: { guestCompanyId?: string | null }) {
        return !this.guestCompanyId;
      },
    },
    scope: { type: String, required: true, maxlength: ASSIGNMENT_LIMITS.scope },
    from: day,
    to: day,
    level: {
      type: String,
      enum: Object.keys(ASSIGNMENT_LEVELS),
      required: true,
    },
    stepIds: { type: [Schema.Types.ObjectId], default: [] },
    vaultIds: { type: [Schema.Types.ObjectId], default: [] },
    requirements: {
      type: [{ type: String, enum: Object.keys(QUALIFICATION_KINDS) }],
      default: [],
    },
    amountCents: { type: Number, default: null, min: 0 },
    state: { type: String, enum: ASSIGNMENT_STATES, default: "offered" },
    notes: {
      type: [
        new Schema(
          {
            side: { type: String, enum: SIDES, required: true },
            text: {
              type: String,
              required: true,
              maxlength: ASSIGNMENT_LIMITS.note,
            },
            at: { type: Date, required: true },
            byUserId: { type: Schema.Types.ObjectId, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    people: {
      type: [
        new Schema(
          {
            userId: { type: Schema.Types.ObjectId, required: true },
            since: { type: Date, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    keptOut: { type: [Schema.Types.ObjectId], default: [] },
    projectNumber: { type: String, default: "", maxlength: 60 },
    costCentre: { type: String, default: "", maxlength: 60 },
    approvals: {
      type: [
        new Schema(
          {
            ref: { type: String, required: true },
            byUserId: { type: Schema.Types.ObjectId, required: true },
            name: { type: String, default: "" },
            at: { type: Date, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    acceptedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    endedBy: { type: String, enum: [...SIDES, null], default: null },
    createdBy: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true }
);

GuestAssignmentSchema.index({ tenantId: 1, submitId: 1 });
// A project has one customer.
GuestAssignmentSchema.index(
  { tenantId: 1, submitId: 1, kind: 1 },
  {
    unique: true,
    partialFilterExpression: { kind: "customer", state: "accepted" },
  }
);
// Jobs of a company, whoever gave them.
GuestAssignmentSchema.index({ guestCompanyId: 1, state: 1 });
GuestAssignmentSchema.index({ emailAddress: 1, state: 1 });

export default defineModel<GuestAssignmentInterface>(
  "GuestAssignment",
  "company",
  GuestAssignmentSchema
);
