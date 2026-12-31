import { Schema, Types } from "mongoose";
import { defineModel } from "../utils/defineModel";

export type AppPlatform = "ios" | "android";

/**
 * A phone that gets notifications. It belongs to whoever signed in on it
 * last; signing out deletes it, and so does Apple or Google saying that the
 * app is gone. A phone nobody has used for half a year goes by itself.
 *
 * Like the account it belongs to no company: one phone hears from all the
 * companies somebody works with. Who is told about what is decided in the
 * company where it happened (daily/notify.ts), never here.
 */
export interface AppDeviceInterface {
  _id: Types.ObjectId;
  /** Mongo `User._id`. */
  dbUserId: Types.ObjectId;
  platform: AppPlatform;
  /** Address at Apple (APNs) or Google (FCM). */
  token: string;
  lastSeenAt: Date;
}

const HALF_A_YEAR_SECONDS = 183 * 24 * 60 * 60;

const AppDeviceSchema = new Schema<AppDeviceInterface>(
  {
    dbUserId: { type: Schema.Types.ObjectId, required: true, ref: "User" },
    platform: { type: String, required: true, enum: ["ios", "android"] },
    token: { type: String, required: true },
    lastSeenAt: { type: Date, required: true },
  },
  { versionKey: false }
);

AppDeviceSchema.index({ token: 1 }, { unique: true });
AppDeviceSchema.index({ dbUserId: 1 });
AppDeviceSchema.index(
  { lastSeenAt: 1 },
  { expireAfterSeconds: HALF_A_YEAR_SECONDS }
);

export default defineModel<AppDeviceInterface>(
  "AppDevice",
  "everyone",
  AppDeviceSchema,
  "appdevices"
);
