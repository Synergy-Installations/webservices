import mongoose, { Document, Schema } from "mongoose";
import { defineModel } from "../utils/defineModel";

export interface TeamInterface extends Document<string> {
  name: string;
  active: boolean;
  color: string; // hex colour used to tint the team's calendar events
  createdAt: Date;
  /** Secret token of the team's subscribable ICS feed (bookings export). */
  icsToken?: string | null;
  /** Team's own calendar (secret iCal URL) whose busy days become blocks. */
  externalCalendarUrl?: string | null;
  /** Only all-day / multi-day external events block a day (default true). */
  externalAllDayOnly: boolean;
  externalSyncedAt?: Date | null;
  externalSyncError?: string | null;
  /** Booked days on which the external calendar reports the team as busy. */
  externalSyncConflicts: string[];
  /**
   * Components the team can install (funnel option uids, see
   * scheduling/capabilities.ts). Empty = never matched automatically.
   */
  capabilities: string[];
}

export interface GetTeams {
  success: boolean;
  data: TeamInterface[];
}

const TeamSchema = new Schema<TeamInterface>({
  name: { type: String, required: true },
  active: { type: Boolean, required: true, default: true },
  color: { type: String, required: true, default: "#0CC0DF" },
  createdAt: { type: Date, default: Date.now, required: true },
  icsToken: { type: String, required: false, default: null },
  externalCalendarUrl: { type: String, required: false, default: null },
  externalAllDayOnly: { type: Boolean, required: true, default: true },
  externalSyncedAt: { type: Date, required: false, default: null },
  externalSyncError: { type: String, required: false, default: null },
  externalSyncConflicts: { type: [String], required: true, default: [] },
  capabilities: { type: [String], required: true, default: [] },
});

TeamSchema.index(
  { icsToken: 1 },
  { unique: true, partialFilterExpression: { icsToken: { $type: "string" } } }
);

export default defineModel<TeamInterface>("Team", "company", TeamSchema);
