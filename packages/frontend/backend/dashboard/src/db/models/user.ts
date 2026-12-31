import mongoose, { Document, Schema } from "mongoose";
import { defineModel } from "../utils/defineModel";

export interface GetUsers {
  success: boolean;
  data: UserInterface[];
}

export interface UserInterface extends Document<string> {
  status: "missing_requirements" | "complete" | "incomplete" | "abandoned";
  firstName: string | null;
  lastName: string | null;
  createdAt: Date;
  emailAddress: string;
  phoneNumber: string | null;
  verifications: {
    emailAddress: boolean;
    phoneNumber: boolean;
  };
  createdUserAuthId: string | null;
  /**
   * Authorization (source of truth — Clerk metadata is only read once, see
   * `accessRightsSyncedAt`). Same vocabulary as before: "all:*", "montage:*" …
   */
  accessRights: string[];
  /** Set when the user's rights were first copied over from Clerk. */
  accessRightsSyncedAt: Date | null;
  /** „Eigene Rollen“ of the operator the rights came from. */
  roleId?: string | null;
  /** Montageteam the user belongs to as Monteur (set by an admin). */
  montageTeamId: mongoose.Types.ObjectId | null;
  /** When they last set up a company of their own (portal/signUp.ts). */
  companySignUpAt?: Date | null;
  /** Of the dashboard, chosen in „Persönliche Einstellungen“. */
  language?: "de" | "en" | null;
  /** Secret address of the own calendar (portal/personalCalendar.ts). */
  calendarToken?: string;
}

const UserSchema = new Schema<UserInterface>({
  status: {
    type: String,
    enum: ["missing_requirements", "complete", "incomplete", "abandoned"],
    required: true,
  },
  firstName: { type: String, required: false, default: null },
  lastName: { type: String, required: false, default: null },
  createdAt: { type: Date, default: Date.now, required: true },
  emailAddress: { type: String, required: true },
  phoneNumber: { type: String, required: false },
  verifications: {
    emailAddress: { type: Boolean, default: false },
    phoneNumber: { type: Boolean, default: false },
  },
  createdUserAuthId: { type: String, required: false },
  accessRights: { type: [String], required: true, default: [] },
  accessRightsSyncedAt: { type: Date, required: false, default: null },
  roleId: { type: String, required: false, default: null },
  montageTeamId: {
    type: Schema.Types.ObjectId,
    ref: "Team",
    required: false,
    default: null,
  },
  companySignUpAt: { type: Date, required: false },
  language: { type: String, enum: ["de", "en", null], default: null },
  // Never along with a person: whoever has it sees their appointments.
  calendarToken: { type: String, required: false, select: false },
});

UserSchema.index({ createdUserAuthId: 1 });
UserSchema.index({ montageTeamId: 1 });
UserSchema.index(
  { calendarToken: 1 },
  {
    unique: true,
    partialFilterExpression: { calendarToken: { $type: "string" } },
  }
);

export default defineModel<UserInterface>("User", "everyone", UserSchema);
