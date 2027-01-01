import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * What a person set up only for themselves in one company
 * (/dashboard/ich). One document per person and company.
 */
export interface PersonalSetupInterface {
  _id: Types.ObjectId;
  tenantId: string;
  /** Mongo `User._id`. */
  userId: Types.ObjectId;
  /** Arrangement of the start page (`ListSetup`), see builder/lists.ts. */
  home: unknown;
  /** `NoticeSettings`, see daily/notices.ts. */
  notices: unknown;
  /** `TourState`, see tour/state.ts. Nobody else gets to see it. */
  tour?: unknown;
  /** Questions to Claude in the tour since it began. */
  tourAsked?: number;
  updatedAt: Date;
}

const PersonalSetupSchema = new Schema<PersonalSetupInterface>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    home: { type: Schema.Types.Mixed, required: false, default: null },
    notices: { type: Schema.Types.Mixed, required: false, default: null },
    tour: { type: Schema.Types.Mixed, required: false, default: null },
    tourAsked: { type: Number, required: false, default: 0, min: 0 },
    updatedAt: { type: Date, required: true },
  },
  { minimize: false }
);

PersonalSetupSchema.index({ tenantId: 1, userId: 1 }, { unique: true });

export default defineModel<PersonalSetupInterface>(
  "PersonalSetup",
  "company",
  PersonalSetupSchema
);
