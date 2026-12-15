import mongoose from "mongoose";
import TeamDayOccupancy from "../db/models/teamDayOccupancy";
import Booking from "../db/models/booking";
import Submit from "../db/models/submit";
import { getConfig } from "./config";
import { calendarDays, leadTimeWeeks } from "./rules";
import { addDays, isWorkingDay, nextWorkingDay, todayKey } from "./dates";
import {
  earliestStart,
  loadCandidateTeams,
  placementsForStart,
} from "./availability";
import Team from "../db/models/team";
import { extractSubmitFields } from "./submitFields";

const { ObjectId } = mongoose.Types;

export type ConflictCode =
  | "SLOT_TAKEN"
  | "HOLD_EXPIRED"
  | "TARGET_TEAM_BUSY"
  | "ALREADY_BOOKED"
  | "OUTSIDE_WINDOW";

/** Raised on a scheduling conflict; API routes map this to HTTP 409. */
export class ConflictError extends Error {
  code: ConflictCode;
  constructor(code: ConflictCode) {
    super(code);
    this.name = "ConflictError";
    this.code = code;
  }
}

async function withTransaction<T>(
  fn: (session: mongoose.ClientSession) => Promise<T>
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result!;
  } finally {
    await session.endSession();
  }
}

export interface HoldResult {
  holdId: mongoose.Types.ObjectId;
  teamIds: mongoose.Types.ObjectId[];
  workingDays: string[];
  expiresAt: Date;
}

/**
 * Reserve the working days a job needs on `teamCount` free teams. The unique
 * `{teamId,dateKey}` index rejects the loser of any race (→ SLOT_TAKEN); the
 * hold's `expiresAt` lets abandoned checkouts self-heal via the TTL index.
 */
export async function createHold({
  inquiryId,
  startDate,
  teamCount = 1,
  kWp,
  components = [],
  teamIds,
}: {
  inquiryId: string;
  startDate: string;
  teamCount?: number;
  kWp: number;
  components?: string[];
  /** Explicit Montagefirma(s) chosen by an admin; see AvailabilityInput. */
  teamIds?: string[];
}): Promise<HoldResult> {
  if (teamIds?.length) teamCount = teamIds.length;
  const cfg = await getConfig();
  const span = calendarDays(kWp, teamCount, cfg);
  const s0 = nextWorkingDay(startDate, cfg);
  const expiresAt = new Date(Date.now() + cfg.holdTtlMinutes * 60_000);
  const holdId = new ObjectId();

  try {
    let assigned: mongoose.Types.ObjectId[] = [];
    let allDays: string[] = [];
    await withTransaction(async (session) => {
      const teams = await loadCandidateTeams(teamIds, session);
      // Load each candidate team's occupancy over a generous window so the
      // gap-aware placement can skip busy days. Days past the window read as free;
      // the unique {teamId,dateKey} index is the final guard on any real overlap.
      const occ = await TeamDayOccupancy.find({
        dateKey: { $gte: s0, $lte: addDays(s0, span * 4 + 60) },
      })
        .select({ teamId: 1, dateKey: 1 })
        .session(session)
        .lean();
      const busy = new Set(occ.map((o: any) => `${o.teamId}|${o.dateKey}`));
      const placements = placementsForStart(startDate, span, teams, busy, cfg);
      if (placements.length < teamCount) throw new ConflictError("SLOT_TAKEN");
      const chosen = placements.slice(0, teamCount);
      assigned = chosen.map((p) => new ObjectId(p.teamId));
      allDays = Array.from(
        new Set(chosen.flatMap((p) => p.workingDays))
      ).sort();

      const docs = chosen.flatMap((p) =>
        p.workingDays.map((dateKey) => ({
          teamId: new ObjectId(p.teamId),
          dateKey,
          type: "hold" as const,
          holdId,
          inquiryId: new ObjectId(inquiryId),
          expiresAt,
        }))
      );
      await TeamDayOccupancy.insertMany(docs, { session, ordered: true });
    });
    return { holdId, teamIds: assigned, workingDays: allDays, expiresAt };
  } catch (e: any) {
    if (e?.code === 11000) throw new ConflictError("SLOT_TAKEN");
    throw e;
  }
}

export interface BookingSnapshot {
  teamCount: number;
  leadTimeWeeks: number;
  customerName: string;
  phone?: string;
  email?: string;
  address: string;
  kWp: number;
  components: string[];
  documentsUrl?: string;
  createdBy?: string;
}

/**
 * Promote a hold's day-docs into a permanent booking (drop `expiresAt` so the
 * TTL ignores them) and create the human-readable Booking record.
 */
export async function confirmBooking({
  holdId,
  snapshot,
}: {
  holdId: string;
  snapshot: BookingSnapshot;
}): Promise<{ bookingId: mongoose.Types.ObjectId }> {
  try {
    return await withTransaction(async (session) => {
      const occ = await TeamDayOccupancy.find({
        holdId: new ObjectId(holdId),
        type: "hold",
      })
        .session(session)
        .lean();
      if (occ.length === 0) throw new ConflictError("HOLD_EXPIRED");

      const bookingId = new ObjectId();
      const teamIds = Array.from(
        new Set(occ.map((o: any) => String(o.teamId)))
      ).map((id) => new ObjectId(id));
      const days = Array.from(
        new Set(occ.map((o: any) => o.dateKey as string))
      ).sort();

      await TeamDayOccupancy.updateMany(
        { holdId: new ObjectId(holdId) },
        {
          $set: { type: "booking", bookingId },
          $unset: { expiresAt: "", holdId: "" },
        },
        { session }
      );

      await Booking.create(
        [
          {
            _id: bookingId,
            inquiryId: occ[0].inquiryId,
            teamIds,
            startDate: days[0],
            endDate: days[days.length - 1],
            workingDays: days,
            durationDays: days.length,
            teamCount: snapshot.teamCount,
            leadTimeWeeks: snapshot.leadTimeWeeks,
            status: "confirmed",
            customerName: snapshot.customerName,
            phone: snapshot.phone,
            email: snapshot.email,
            address: snapshot.address,
            kWp: snapshot.kWp,
            components: snapshot.components,
            documentsUrl: snapshot.documentsUrl,
            createdAt: new Date(),
            updatedAt: new Date(),
            createdBy: snapshot.createdBy,
          },
        ],
        { session }
      );

      return { bookingId };
    });
  } catch (e: any) {
    // Partial-unique {inquiryId} where status:"confirmed" — this Submit already
    // has an active booking. Surface it immediately so the UI can offer "keep or
    // change" instead of a delayed generic failure.
    if (e?.code === 11000) throw new ConflictError("ALREADY_BOOKED");
    throw e;
  }
}

/**
 * Admin one-shot: schedule an existing Submit onto a team/start day. Derives
 * kWp / components / contact from the Submit's funnel data, holds the days, then
 * confirms — making the calendar useful before any customer-facing flow exists.
 */
export async function scheduleSubmit({
  submitId,
  startDate,
  teamCount = 1,
  teamIds,
  createdBy,
  enforceBookingWindow = false,
}: {
  submitId: string;
  startDate: string;
  teamCount?: number;
  teamIds?: string[];
  createdBy?: string;
  /** Public funnel: enforce lead time / horizon / working day server-side. */
  enforceBookingWindow?: boolean;
}): Promise<{ bookingId: mongoose.Types.ObjectId }> {
  if (teamIds?.length) teamCount = teamIds.length;
  const submit = await Submit.findById(submitId).lean();
  if (!submit) throw new Error("SUBMIT_NOT_FOUND");

  const fields = extractSubmitFields(submit);
  // Anfragen entered by hand may have no address yet; a clear answer instead
  // of failing on the required fields of the booking.
  if (!fields.address) throw new Error("ADDRESS_MISSING");
  const cfg = await getConfig();

  if (enforceBookingWindow) {
    assertInBookingWindow(startDate, fields.components, cfg);
  }

  // Fail fast — otherwise the hold below would be created and then linger
  // (blocking the days for holdTtlMinutes) when confirm hits ALREADY_BOOKED.
  if (await Booking.exists({ inquiryId: submitId, status: "confirmed" })) {
    throw new ConflictError("ALREADY_BOOKED");
  }

  const hold = await createHold({
    inquiryId: submitId,
    startDate,
    teamCount,
    kWp: fields.kWp,
    components: fields.components,
    teamIds,
  });

  try {
    return await confirmBooking({
      holdId: String(hold.holdId),
      snapshot: {
        teamCount,
        leadTimeWeeks: leadTimeWeeks(fields.components, cfg),
        customerName: fields.customerName,
        phone: fields.phone,
        email: fields.email,
        address: fields.address,
        kWp: fields.kWp,
        components: fields.components,
        createdBy,
      },
    });
  } catch (e) {
    // Free the days right away instead of waiting for the TTL to expire.
    await releaseHold(String(hold.holdId)).catch(() => undefined);
    throw e;
  }
}

/** Delete the (still unconfirmed) day-docs of a hold. */
export async function releaseHold(holdId: string): Promise<void> {
  await TeamDayOccupancy.deleteMany({
    holdId: new ObjectId(holdId),
    type: "hold",
  });
}

/**
 * Customer bookings must respect the Regelwerk: a real date-key, a working
 * day, not before the lead time and not beyond the horizon. (The picker only
 * offers such days, but the public endpoint must not trust the client.)
 */
export function assertInBookingWindow(
  startDate: string,
  components: string[],
  cfg: Awaited<ReturnType<typeof getConfig>>
): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    throw new ConflictError("OUTSIDE_WINDOW");
  }
  const earliest = nextWorkingDay(earliestStart(components, cfg), cfg);
  const latest = addDays(todayKey(), cfg.horizonDays);
  if (
    !isWorkingDay(startDate, cfg) ||
    startDate < earliest ||
    startDate > latest
  ) {
    throw new ConflictError("OUTSIDE_WINDOW");
  }
}

/** The current confirmed booking for an inquiry, or null. */
export async function getSubmitBooking(submitId: string) {
  return Booking.findOne({
    inquiryId: new ObjectId(submitId),
    status: "confirmed",
  }).lean();
}

/**
 * Re-schedule a Submit onto a new start day: within a single transaction cancel
 * the existing confirmed booking (free its occupancy) and book the new span, so
 * the slot is never briefly unbooked. Derives kWp/components from the Submit.
 */
export async function rescheduleSubmit({
  submitId,
  startDate,
  teamCount = 1,
  teamIds,
  createdBy,
}: {
  submitId: string;
  startDate: string;
  teamCount?: number;
  teamIds?: string[];
  createdBy?: string;
}): Promise<{ bookingId: mongoose.Types.ObjectId }> {
  if (teamIds?.length) teamCount = teamIds.length;
  const submit = await Submit.findById(submitId).lean();
  if (!submit) throw new Error("SUBMIT_NOT_FOUND");

  const fields = extractSubmitFields(submit);
  // Anfragen entered by hand may have no address yet; a clear answer instead
  // of failing on the required fields of the booking.
  if (!fields.address) throw new Error("ADDRESS_MISSING");
  const cfg = await getConfig();
  const inquiryId = new ObjectId(submitId);
  const span = calendarDays(fields.kWp, teamCount, cfg);
  const s0 = nextWorkingDay(startDate, cfg);

  try {
    const bookingId = new ObjectId();
    await withTransaction(async (session) => {
      // 1) Cancel the existing confirmed booking + free its days.
      const existing = await Booking.find({
        inquiryId,
        status: "confirmed",
      }).session(session);
      for (const b of existing) {
        b.status = "cancelled";
        b.updatedAt = new Date();
        await b.save({ session });
      }
      await TeamDayOccupancy.deleteMany(
        { bookingId: { $in: existing.map((b) => b._id) } },
        { session }
      );

      // 2) Recompute the gap-aware placement for the new span and book it. The
      // existing booking's days were just freed above, so re-booking onto
      // overlapping days works. Teams fill the gaps around any other bookings.
      const teams = await loadCandidateTeams(teamIds, session);
      const occ = await TeamDayOccupancy.find({
        dateKey: { $gte: s0, $lte: addDays(s0, span * 4 + 60) },
      })
        .select({ teamId: 1, dateKey: 1 })
        .session(session)
        .lean();
      const busy = new Set(occ.map((o: any) => `${o.teamId}|${o.dateKey}`));
      const placements = placementsForStart(startDate, span, teams, busy, cfg);
      if (placements.length < teamCount) throw new ConflictError("SLOT_TAKEN");
      const chosen = placements.slice(0, teamCount);
      const assigned = chosen.map((p) => new ObjectId(p.teamId));
      const days = Array.from(
        new Set(chosen.flatMap((p) => p.workingDays))
      ).sort();

      const docs = chosen.flatMap((p) =>
        p.workingDays.map((dateKey) => ({
          teamId: new ObjectId(p.teamId),
          dateKey,
          type: "booking" as const,
          bookingId,
          inquiryId,
        }))
      );
      await TeamDayOccupancy.insertMany(docs, { session, ordered: true });

      await Booking.create(
        [
          {
            _id: bookingId,
            inquiryId,
            teamIds: assigned,
            startDate: days[0],
            endDate: days[days.length - 1],
            workingDays: days,
            durationDays: days.length,
            teamCount,
            leadTimeWeeks: leadTimeWeeks(fields.components, cfg),
            status: "confirmed",
            customerName: fields.customerName,
            phone: fields.phone,
            email: fields.email,
            address: fields.address,
            kWp: fields.kWp,
            components: fields.components,
            createdAt: new Date(),
            updatedAt: new Date(),
            createdBy,
          },
        ],
        { session }
      );
    });
    return { bookingId };
  } catch (e: any) {
    if (e?.code === 11000) throw new ConflictError("SLOT_TAKEN");
    throw e;
  }
}

/** Cancel a booking and free its team-days (delete the occupancy docs). */
export async function cancelBooking(bookingId: string): Promise<{ ok: true }> {
  return withTransaction(async (session) => {
    const booking = await Booking.findById(bookingId).session(session);
    if (!booking) throw new Error("BOOKING_NOT_FOUND");
    booking.status = "cancelled";
    booking.updatedAt = new Date();
    await booking.save({ session });
    await TeamDayOccupancy.deleteMany(
      { bookingId: new ObjectId(bookingId) },
      { session }
    );
    return { ok: true };
  });
}

/**
 * Delete a Submit together with everything it occupies in the
 * Montagekalender: its bookings (confirmed and cancelled — they carry the
 * customer's contact data) and all team-day docs (booking days and open
 * holds), so the days become bookable again. One transaction, so a failure
 * never leaves orphaned slots or a half-deleted inquiry.
 */
export async function deleteSubmitWithBookings(submitId: string): Promise<{
  deletedSubmit: number;
  deletedBookings: number;
  freedDays: number;
}> {
  return withTransaction(async (session) => {
    const inquiryId = new ObjectId(submitId);
    const bookings = await Booking.find({ inquiryId })
      .select({ _id: 1 })
      .session(session)
      .lean();
    const bookingIds = bookings.map((b: any) => b._id);

    const occ = await TeamDayOccupancy.deleteMany(
      {
        $or: [
          { inquiryId },
          ...(bookingIds.length ? [{ bookingId: { $in: bookingIds } }] : []),
        ],
      },
      { session }
    );
    const bk = await Booking.deleteMany({ inquiryId }, { session });
    const sub = await Submit.deleteOne({ _id: inquiryId }, { session });

    return {
      deletedSubmit: sub.deletedCount ?? 0,
      deletedBookings: bk.deletedCount ?? 0,
      freedDays: occ.deletedCount ?? 0,
    };
  });
}

/**
 * Reassign a (single-team) booking to another team. The unique index prevents
 * colliding with the target team's existing occupancy (→ TARGET_TEAM_BUSY).
 */
export async function reassignBooking({
  bookingId,
  fromTeamId,
  toTeamId,
}: {
  bookingId: string;
  fromTeamId: string;
  toTeamId: string;
}): Promise<{ ok: true }> {
  try {
    return await withTransaction(async (session) => {
      const booking = await Booking.findById(bookingId).session(session);
      if (!booking || booking.status !== "confirmed") {
        throw new Error("BOOKING_NOT_FOUND");
      }
      const teamIdsNow = booking.teamIds.map(String);
      if (!teamIdsNow.includes(String(fromTeamId))) {
        throw new Error("FROM_TEAM_NOT_IN_BOOKING");
      }
      if (fromTeamId === toTeamId) return { ok: true as const };
      // Two-team job: moving onto the other team would merge both onto one.
      if (teamIdsNow.includes(String(toTeamId))) {
        throw new ConflictError("TARGET_TEAM_BUSY");
      }
      if (!(await Team.exists({ _id: toTeamId }).session(session))) {
        throw new Error("TEAM_NOT_FOUND");
      }

      await TeamDayOccupancy.updateMany(
        {
          bookingId: new ObjectId(bookingId),
          teamId: new ObjectId(fromTeamId),
        },
        { $set: { teamId: new ObjectId(toTeamId) } },
        { session }
      );
      booking.teamIds = booking.teamIds.map((id: mongoose.Types.ObjectId) =>
        String(id) === fromTeamId ? new ObjectId(toTeamId) : id
      );
      booking.updatedAt = new Date();
      await booking.save({ session });
      return { ok: true };
    });
  } catch (e: any) {
    if (e?.code === 11000) throw new ConflictError("TARGET_TEAM_BUSY");
    throw e;
  }
}

/** Expand a date range into working-day block docs for a team. */
export async function createBlock({
  teamId,
  from,
  to,
  reason,
}: {
  teamId: string;
  from: string;
  to: string;
  reason?: string;
}): Promise<{ created: number }> {
  const cfg = await getConfig();
  const days: string[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) {
    if (isWorkingDay(k, cfg)) days.push(k);
  }
  try {
    const docs = days.map((dateKey) => ({
      teamId: new ObjectId(teamId),
      dateKey,
      type: "block" as const,
      reason,
      source: "manual" as const,
    }));
    // All-or-nothing: a single taken day must not leave half the range blocked.
    const created = await withTransaction(async (session) => {
      const res = await TeamDayOccupancy.insertMany(docs, {
        ordered: true,
        session,
      });
      return res.length;
    });
    return { created };
  } catch (e: any) {
    if (e?.code === 11000) throw new ConflictError("SLOT_TAKEN");
    throw e;
  }
}

/** Remove a single block occupancy doc by its id. */
export async function deleteBlock(occupancyId: string): Promise<{ ok: true }> {
  await TeamDayOccupancy.deleteOne({
    _id: new ObjectId(occupancyId),
    type: "block",
  });
  return { ok: true };
}
