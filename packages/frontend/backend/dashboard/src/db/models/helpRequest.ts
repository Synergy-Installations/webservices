import { Schema, Types } from "mongoose";
import {
  HELP_LIMITS,
  HELP_STATES,
  type HelpSide,
  type HelpState,
} from "../../companies/helpRules";
import { defineModel } from "../utils/defineModel";

export interface StoredHelpEntry {
  side: HelpSide;
  /** Mongo `User._id`. */
  by: Types.ObjectId;
  text: string;
  at: Date;
}

/**
 * A question of somebody in a company to the operator. It belongs to the
 * company that asks; the operator reads and answers it (companies/helpStore).
 * Only what the person typed, the page and an error code: never contents.
 */
export interface HelpRequestInterface {
  _id: Types.ObjectId;
  tenantId: string;
  /** Mongo `User._id`. */
  askedBy: Types.ObjectId;
  state: HelpState;
  page: string;
  problem: string;
  entries: StoredHelpEntry[];
  lastAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const HelpRequestSchema = new Schema<HelpRequestInterface>(
  {
    askedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    state: {
      type: String,
      enum: Object.keys(HELP_STATES),
      default: "open",
    },
    page: { type: String, default: "", maxlength: HELP_LIMITS.page },
    problem: { type: String, default: "", maxlength: HELP_LIMITS.problem },
    entries: {
      type: [
        new Schema<StoredHelpEntry>(
          {
            side: {
              type: String,
              enum: ["company", "operator"],
              required: true,
            },
            by: { type: Schema.Types.ObjectId, ref: "User", required: true },
            text: { type: String, required: true, maxlength: HELP_LIMITS.text },
            at: { type: Date, required: true },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    lastAt: { type: Date, required: true },
  },
  { timestamps: true }
);

HelpRequestSchema.index({ tenantId: 1, lastAt: -1 });
// The operator: of all companies, the latest first.
HelpRequestSchema.index({ lastAt: -1 });

export default defineModel<HelpRequestInterface>(
  "HelpRequest",
  "company",
  HelpRequestSchema,
  "helprequests"
);
