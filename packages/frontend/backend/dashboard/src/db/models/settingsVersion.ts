import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

/**
 * How a part of the settings looked after a save („Verlauf“). Written with
 * every save, never changed; see builder/history.ts.
 */
export interface SettingsVersionInterface {
  _id: Types.ObjectId;
  tenantId: string;
  /** Key of the part, see HISTORY_AREAS. */
  area: string;
  /** The whole part as it was then. */
  value: unknown;
  changes: { key: string; before: unknown; after: unknown }[];
  /** Mongo `User._id`; null if nobody did it by hand. */
  by: Types.ObjectId | null;
  at: Date;
  /** The version somebody went back to with this save. */
  restoredFrom: Types.ObjectId | null;
  /** How it was before the first save that was kept. */
  isStart: boolean;
}

const SettingsVersionSchema = new Schema<SettingsVersionInterface>(
  {
    area: { type: String, required: true },
    value: { type: Schema.Types.Mixed, required: false, default: null },
    changes: {
      type: [
        new Schema(
          {
            key: { type: String, required: true },
            before: { type: Schema.Types.Mixed, default: null },
            after: { type: Schema.Types.Mixed, default: null },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    at: { type: Date, required: true },
    restoredFrom: { type: Schema.Types.ObjectId, default: null },
    isStart: { type: Boolean, required: true, default: false },
  },
  { minimize: false }
);

SettingsVersionSchema.index({ tenantId: 1, area: 1, at: -1 });
SettingsVersionSchema.index({ tenantId: 1, at: -1 });

export default defineModel<SettingsVersionInterface>(
  "SettingsVersion",
  "company",
  SettingsVersionSchema
);
