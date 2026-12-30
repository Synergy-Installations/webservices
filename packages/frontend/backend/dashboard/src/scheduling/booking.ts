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
  matchMode,
  planForStart,
  spanTeamCount,
  TeamMatch,
  TeamPlan,
} from "./availability";
import Team from "../db/models/team";
import Asset from "../db/models/asset";
import Chat from "../db/models/chat";
import Invitation from "../db/models/invitation";
import Message from "../db/models/message";
import Step from "../db/models/step";
import Vault from "../db/models/vault";
import { extractSubmitFields } from "./submitFields";
import { extractRequirements, TeamAssignment } from "./capabilities";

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
  assignments: TeamAssignment[];
  uncovered: string[];
}

/**
 * Load the occupancy around `startDate` and choose the teams for the job (see
 * `planForStart`). Throws SLOT_TAKEN when no valid team combination is free.
 */
async function planPlacement(
  session: mongoose.ClientSession,
  {
    startDate,
    kWp,
    match,
  }: { startDate: string; kWp: number; match: TeamMatch }
): Promise<TeamPlan> {
  const cfg = await getConfig();
  const span = calendarDays(kWp, spanTeamCount(match), cfg);
  const s0 = nextWorkingDay(startDate, cfg);
  const teams = await loadCandidateTeams(
    match.teamIds,
    session,
    matchMode(match)
  );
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
  const plan = planForStart(startDate, span, teams, busy, cfg, match);
  if (!plan) throw new ConflictError("SLOT_TAKEN");
  return plan;
}

/**
 * Reserve the working days a job needs on the matched teams. The unique
 * `{teamId,dateKey}` index rejects the loser of any race (→ SLOT_TAKEN); the
 * hold's `expiresAt` lets abandoned checkouts self-heal via the TTL index.
 */
export async function createHold({
  inquiryId,
  startDate,
  teamCount = 1,
  kWp,
  teamIds,
  requirements,
  preferredTeamId,
}: {
  inquiryId: string;
  startDate: string;
  teamCount?: number;
  kWp: number;
  components?: string[];
  /** Explicit Montagefirma(s) chosen by an admin; see TeamMatch. */
  teamIds?: string[];
  /** Capability keys the job needs → capability matching; see TeamMatch. */
  requirements?: string[];
  preferredTeamId?: string | null;
}): Promise<HoldResult> {
  const cfg = await getConfig();
  const expiresAt = new Date(Date.now() + cfg.holdTtlMinutes * 60_000);
  const holdId = new ObjectId();

  try {
    let plan: TeamPlan | null = null;
    await withTransaction(async (session) => {
      plan = await planPlacement(session, {
        startDate,
        kWp,
        match: { teamIds, requirements, preferredTeamId, teamCount },
      });
      const docs = plan.placements.flatMap((p) =>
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
    const p = plan as TeamPlan | null;
    if (!p) throw new ConflictError("SLOT_TAKEN");
    return {
      holdId,
      teamIds: p.teamIds.map((id) => new ObjectId(id)),
      workingDays: p.workingDays,
      expiresAt,
      assignments: p.assignments,
      uncovered: p.uncovered,
    };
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
  requirements?: string[];
  assignments?: TeamAssignment[];
  /** Display title per capability key (from the Submit). */
  labels?: Record<string, string>;
  uncovered?: string[];
  preferredTeamId?: string | null;
  bookedBy?: "customer" | "admin";
}

/** Booking fields describing "wer macht was" (shared by confirm/reschedule). */
function assignmentFields(
  snapshot: Pick<
    BookingSnapshot,
    | "requirements"
    | "assignments"
    | "labels"
    | "uncovered"
    | "preferredTeamId"
    | "bookedBy"
  >
) {
  const labels = snapshot.labels ?? {};
  return {
    requirements: snapshot.requirements ?? [],
    assignments: (snapshot.assignments ?? []).map((a) => ({
      teamId: new ObjectId(a.teamId),
      capabilities: a.capabilities,
      labels: a.capabilities.map((k) => labels[k] ?? k),
    })),
    uncovered: snapshot.uncovered ?? [],
    preferredTeamId: snapshot.preferredTeamId
      ? new ObjectId(snapshot.preferredTeamId)
      : null,
    bookedBy: snapshot.bookedBy ?? "admin",
  };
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
            ...assignmentFields(snapshot),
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
  teamIds,
  preferredTeamId,
  createdBy,
  bookedBy = "admin",
  enforceBookingWindow = false,
}: {
  submitId: string;
  startDate: string;
  /** Ignored — the team count follows from teamIds / capability matching. */
  teamCount?: number;
  /** Explicit Montagefirma(s); otherwise teams are matched by capability. */
  teamIds?: string[];
  /** Team the customer would like; must be part of the matched teams. */
  preferredTeamId?: string | null;
  createdBy?: string;
  bookedBy?: "customer" | "admin";
  /** Public funnel: enforce lead time / horizon / working day server-side. */
  enforceBookingWindow?: boolean;
}): Promise<{ bookingId: mongoose.Types.ObjectId }> {
  const submit = await Submit.findById(submitId).lean<any>();
  if (!submit) throw new Error("SUBMIT_NOT_FOUND");

  const fields = extractSubmitFields(submit);
  // Anfragen entered by hand may have no address yet; a clear answer instead
  // of failing on the required fields of the booking.
  if (!fields.address) throw new Error("ADDRESS_MISSING");
  const requirements = extractRequirements(submit.data);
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
    kWp: fields.kWp,
    components: fields.components,
    teamIds,
    requirements: requirements.keys,
    preferredTeamId,
  });

  try {
    return await confirmBooking({
      holdId: String(hold.holdId),
      snapshot: {
        teamCount: hold.teamIds.length,
        leadTimeWeeks: leadTimeWeeks(fields.components, cfg),
        customerName: fields.customerName,
        phone: fields.phone,
        email: fields.email,
        address: fields.address,
        kWp: fields.kWp,
        components: fields.components,
        createdBy,
        requirements: requirements.keys,
        assignments: hold.assignments,
        labels: requirements.labels,
        uncovered: hold.uncovered,
        preferredTeamId,
        bookedBy,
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
  teamIds,
  preferredTeamId,
  createdBy,
  bookedBy = "admin",
  enforceBookingWindow = false,
}: {
  submitId: string;
  startDate: string;
  /** Ignored — the team count follows from teamIds / capability matching. */
  teamCount?: number;
  teamIds?: string[];
  preferredTeamId?: string | null;
  createdBy?: string;
  bookedBy?: "customer" | "admin";
  enforceBookingWindow?: boolean;
}): Promise<{ bookingId: mongoose.Types.ObjectId }> {
  const submit = await Submit.findById(submitId).lean<any>();
  if (!submit) throw new Error("SUBMIT_NOT_FOUND");

  const fields = extractSubmitFields(submit);
  // Anfragen entered by hand may have no address yet; a clear answer instead
  // of failing on the required fields of the booking.
  if (!fields.address) throw new Error("ADDRESS_MISSING");
  const requirements = extractRequirements(submit.data);
  const cfg = await getConfig();
  if (enforceBookingWindow) {
    assertInBookingWindow(startDate, fields.components, cfg);
  }
  const inquiryId = new ObjectId(submitId);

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
      const plan = await planPlacement(session, {
        startDate,
        kWp: fields.kWp,
        match: { teamIds, requirements: requirements.keys, preferredTeamId },
      });

      const docs = plan.placements.flatMap((p) =>
        p.workingDays.map((dateKey) => ({
          teamId: new ObjectId(p.teamId),
          dateKey,
          type: "booking" as const,
          bookingId,
          inquiryId,
        }))
      );
      await TeamDayOccupancy.insertMany(docs, { session, ordered: true });

      const days = plan.workingDays;
      await Booking.create(
        [
          {
            _id: bookingId,
            inquiryId,
            teamIds: plan.teamIds.map((id) => new ObjectId(id)),
            startDate: days[0],
            endDate: days[days.length - 1],
            workingDays: days,
            durationDays: days.length,
            teamCount: plan.teamIds.length,
            leadTimeWeeks: leadTimeWeeks(fields.components, cfg),
            status: "confirmed",
            customerName: fields.customerName,
            phone: fields.phone,
            email: fields.email,
            address: fields.address,
            kWp: fields.kWp,
            components: fields.components,
            ...assignmentFields({
              requirements: requirements.keys,
              assignments: plan.assignments,
              labels: requirements.labels,
              uncovered: plan.uncovered,
              preferredTeamId,
              bookedBy,
            }),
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

/** Everything that belongs to one Submit and is stored on its own. */
const SUBMIT_CONTENT = [Step, Chat, Message, Vault, Asset, Invitation];

/**
 * Delete a Submit together with its content (steps, chats, messages, vaults,
 * invitations — nobody could open them any more) and everything it occupies
 * in the Montagekalender: its bookings (confirmed and cancelled — they carry
 * the customer's contact data) and all team-day docs (booking days and open
 * holds), so the days become bookable again. One transaction, so a failure
 * never leaves orphaned slots or a half-deleted inquiry. Uploaded files stay
 * in the storage.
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
    // One after the other: a transaction does not run queries in parallel.
    for (const model of SUBMIT_CONTENT as mongoose.Model<any>[]) {
      await model.deleteMany({ submitId: inquiryId }, { session });
    }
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
      // The new team takes over the old team's part of the job.
      for (const a of booking.assignments ?? []) {
        if (String(a.teamId) === String(fromTeamId)) {
          a.teamId = new ObjectId(toTeamId);
        }
      }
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
