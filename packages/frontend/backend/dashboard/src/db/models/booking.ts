import mongoose, { Document, Schema } from "mongoose";
import type { WorkEffort } from "../../scheduling/duration";
import { defineModel } from "../utils/defineModel";

/**
 * The human-readable Montagetermin — the source of truth for display. The
 * occupancy docs remain the source of truth for availability; a booking
 * denormalises the job-card fields so the calendar never needs a join.
 */
/** Which team does which part of the job (capability keys + display labels). */
export interface BookingAssignment {
  teamId: mongoose.Types.ObjectId;
  capabilities: string[];
  labels: string[];
}

/** „Bitte bestätigen“: what a Montageteam answered to the appointment. */
export interface BookingTeamResponse {
  teamId: mongoose.Types.ObjectId;
  status: "pending" | "accepted" | "declined";
  /** Why the team cannot come. */
  reason?: string;
  respondedAt?: Date;
  respondedBy?: string; // Clerk user id
}

/**
 * reserved: the days are taken until `reservationExpiresAt`; after that the
 * booking no longer counts, even before it is marked as expired (see
 * scheduling/bookingState.ts).
 */
export type BookingStatus = "reserved" | "confirmed" | "expired" | "cancelled";

export interface BookingInterface extends Document<string> {
  inquiryId: mongoose.Types.ObjectId; // the Submit this booking realises
  /** The same id while the booking is reserved or confirmed, else unset. */
  activeInquiryId?: mongoose.Types.ObjectId;
  teamIds: mongoose.Types.ObjectId[]; // 1–3 teams (capability split)
  startDate: string; // date-key "YYYY-MM-DD"
  endDate: string;
  workingDays: string[]; // date-keys occupied
  durationDays: number;
  teamCount: number;
  leadTimeWeeks: number;
  status: BookingStatus;
  /** Last day of a reservation, and the moment that day is over. */
  reservedUntil?: string;
  reservationExpiresAt?: Date;
  /** Each mail goes out once. */
  reservationRemindedAt?: Date;
  expiredNoticeAt?: Date;
  /** The customer gets the mails about this appointment. */
  informCustomer: boolean;
  /** Counts up with every calendar file of the Anfrage (SEQUENCE). */
  calendarSequence: number;
  /** Empty without „Montageteam bestätigt den Termin“. */
  teamResponses: BookingTeamResponse[];
  /** Geräte, taken on all days of the job. */
  equipmentIds: mongoose.Types.ObjectId[];
  /** With „Dauer nach Aufwand“: what the days were planned with. */
  effort?: WorkEffort | null;
  /** Only for these services of the project; none: for all of it. */
  serviceKeys?: string[];
  // Snapshot for the job card (denormalised):
  customerName: string;
  phone?: string;
  email?: string;
  address: string;
  geo?: { lat: number; lng: number };
  kWp: number;
  components: string[];
  documentsUrl?: string; // Bunny.net
  /** Capability keys the Submit required at booking time. */
  requirements: string[];
  /** Per-team split of the requirements ("wer macht was"). */
  assignments: BookingAssignment[];
  /** Requirements none of the assigned teams can do (admin override). */
  uncovered: string[];
  /** Team the customer explicitly asked for, if any. */
  preferredTeamId?: mongoose.Types.ObjectId | null;
  /** Who made the booking — customers may only change their own bookings. */
  bookedBy: "customer" | "admin";
  createdAt: Date;
  updatedAt: Date;
  createdBy?: string; // Clerk user id
  /** The import that created it (dataImport/); it is no news then. */
  importId?: mongoose.Types.ObjectId;
}

export interface GetBookings {
  success: boolean;
  data: BookingInterface[];
}

const BookingSchema = new Schema<BookingInterface>({
  inquiryId: { type: Schema.Types.ObjectId, ref: "Submit", required: true },
  activeInquiryId: { type: Schema.Types.ObjectId, required: false },
  teamIds: { type: [Schema.Types.ObjectId], ref: "Team", required: true },
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  workingDays: { type: [String], required: true },
  durationDays: { type: Number, required: true },
  teamCount: { type: Number, required: true },
  leadTimeWeeks: { type: Number, required: true },
  status: {
    type: String,
    enum: ["reserved", "confirmed", "expired", "cancelled"],
    required: true,
    default: "confirmed",
  },
  reservedUntil: { type: String, required: false },
  reservationExpiresAt: { type: Date, required: false },
  reservationRemindedAt: { type: Date, required: false },
  expiredNoticeAt: { type: Date, required: false },
  informCustomer: { type: Boolean, required: true, default: true },
  calendarSequence: { type: Number, required: true, default: 0 },
  teamResponses: {
    type: [
      {
        _id: false,
        teamId: { type: Schema.Types.ObjectId, ref: "Team", required: true },
        status: {
          type: String,
          enum: ["pending", "accepted", "declined"],
          required: true,
          default: "pending",
        },
        reason: { type: String, required: false },
        respondedAt: { type: Date, required: false },
        respondedBy: { type: String, required: false },
      },
    ],
    default: [],
  },
  equipmentIds: {
    type: [Schema.Types.ObjectId],
    ref: "Equipment",
    default: [],
  },
  effort: {
    type: {
      _id: false,
      parts: [
        {
          _id: false,
          factor: { type: String, required: true },
          label: { type: String, required: true },
          days: { type: Number, required: true },
        },
      ],
      fixedDays: { type: Number, default: null },
      services: {
        type: {
          _id: false,
          hasPlant: { type: Boolean, required: true },
          work: [
            {
              _id: false,
              key: { type: String, required: true },
              name: { type: String, required: true },
              size: { type: String, default: "" },
              hours: { type: Number, required: true },
              missing: { type: String, required: false },
            },
          ],
        },
        required: false,
      },
    },
    required: false,
  },
  serviceKeys: { type: [String], default: undefined },
  customerName: { type: String, required: true },
  phone: { type: String, required: false },
  email: { type: String, required: false },
  address: { type: String, required: true },
  geo: {
    type: { lat: { type: Number }, lng: { type: Number } },
    required: false,
  },
  kWp: { type: Number, required: true },
  components: { type: [String], required: true, default: [] },
  documentsUrl: { type: String, required: false },
  requirements: { type: [String], required: true, default: [] },
  assignments: {
    type: [
      {
        _id: false,
        teamId: { type: Schema.Types.ObjectId, ref: "Team", required: true },
        capabilities: { type: [String], default: [] },
        labels: { type: [String], default: [] },
      },
    ],
    default: [],
  },
  uncovered: { type: [String], required: true, default: [] },
  preferredTeamId: { type: Schema.Types.ObjectId, ref: "Team", default: null },
  bookedBy: {
    type: String,
    enum: ["customer", "admin"],
    required: true,
    default: "admin",
  },
  createdAt: { type: Date, default: Date.now, required: true },
  updatedAt: { type: Date, default: Date.now, required: true },
  createdBy: { type: String, required: false },
  // The import that created it (dataImport/); it is no news then.
  importId: { type: Schema.Types.ObjectId, required: false },
});

// One active (confirmed) booking per inquiry; cancelled ones don't block a re-book.
BookingSchema.index(
  { inquiryId: 1 },
  { unique: true, partialFilterExpression: { status: "confirmed" } }
);
// The same for a reservation and a confirmed booking made at the same moment.
BookingSchema.index(
  { activeInquiryId: 1 },
  {
    unique: true,
    partialFilterExpression: { activeInquiryId: { $exists: true } },
  }
);
BookingSchema.index({ teamIds: 1, startDate: 1 });
BookingSchema.index({ status: 1, reservationExpiresAt: 1 });

export default defineModel<BookingInterface>(
  "Booking",
  "company",
  BookingSchema
);
