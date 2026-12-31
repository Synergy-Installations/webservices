import { Schema } from "mongoose";
import { tenantField } from "../../platform/tenant";
import { defineModel } from "../utils/defineModel";

/**
 * One sign-in on its way from the browser into the app (app/loginCode.ts).
 * Taken out once, and deleted by Mongo when its two minutes are over.
 */
export interface AppLoginCodeInterface {
  tenantId: string;
  /** Never the code itself. */
  codeHash: string;
  challenge: string;
  clerkUserId: string;
  expiresAt: Date;
}

const AppLoginCodeSchema = new Schema<AppLoginCodeInterface>(
  {
    tenantId: tenantField,
    codeHash: { type: String, required: true },
    challenge: { type: String, required: true },
    clerkUserId: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false }
);

AppLoginCodeSchema.index({ codeHash: 1 }, { unique: true });
AppLoginCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default defineModel<AppLoginCodeInterface>(
  "AppLoginCode",
  AppLoginCodeSchema,
  "applogincodes"
);
