import mongoose from "mongoose";
import EquipmentDay from "../db/models/equipmentDay";
import TeamDayOccupancy from "../db/models/teamDayOccupancy";
import Booking from "../db/models/booking";
import Submit from "../db/models/submit";
import { assertUsableEquipment, occupyEquipment } from "../calendar/equipment";
import { isFeatureOn } from "../platform/featureStore";
import { isDayKey } from "../platform/inputs";
import { SUBMIT_DELETION_STEPS } from "../platform/submitDeletion";
import { getConfig } from "./config";
import { leadTimeWeeks } from "./rules";
import {
  addDays,
  endOfDay,
  isWorkingDay,
  nextWorkingDay,
  todayKey,
} from "./dates";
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
import { activeBookings, isActiveBooking, stillTaken } from "./bookingState";
import { plannedDays, WorkEffort, WorkFactor } from "./duration";
import { loadJobFields } from "./jobFields";
import { effortOf, effortOptions, projectWork } from "./projectWork";
import type { TeamAssignment } from "./capabilities";
import { ConflictError, orConflict, withTransaction } from "./transaction";

export { ConflictError, type ConflictCode } from "./transaction";

const { ObjectId } = mongoose.Types;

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
    effort,
    now,
  }: {
    startDate: string;
    kWp: number;
    match: TeamMatch;
    effort?: WorkEffort | null;
    now: Date;
  }
): Promise<TeamPlan> {
  const cfg = await getConfig();
  const span = plannedDays(kWp, spanTeamCount(match), cfg, effort);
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
    ...stillTaken(now),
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
 * Takes the days for the teams. Whoever is second fails on the unique index;
 * days of a reservation that ran out are cleared first, because the database
 * removes them only every now and then.
 */
async function occupyTeamDays(
  session: mongoose.ClientSession,
  placements: TeamPlan["placements"],
  fields: {
    type: "hold" | "booking";
    inquiryId: mongoose.Types.ObjectId;
    holdId?: mongoose.Types.ObjectId;
    bookingId?: mongoose.Types.ObjectId;
    expiresAt?: Date;
  },
  now: Date
): Promise<void> {
  const docs = placements.flatMap((placement) =>
    placement.workingDays.map((dateKey) => ({
      teamId: new ObjectId(placement.teamId),
      dateKey,
      ...fields,
    }))
  );
  await dropExpiredDays(session, docs, now);
  await orConflict(
    "SLOT_TAKEN",
    TeamDayOccupancy.insertMany(docs, { session, ordered: true })
  );
}

const dropExpiredDays = (
  session: mongoose.ClientSession,
  days: readonly { teamId: mongoose.Types.ObjectId; dateKey: string }[],
  now: Date
) =>
  TeamDayOccupancy.deleteMany(
    {
      teamId: { $in: days.map((day) => day.teamId) },
      dateKey: { $in: days.map((day) => day.dateKey) },
      expiresAt: { $lte: now },
    },
    { session }
  );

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
  effort,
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
  /** „Dauer nach Aufwand“, see duration.ts. */
  effort?: WorkEffort | null;
}): Promise<HoldResult> {
  const cfg = await getConfig();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + cfg.holdTtlMinutes * 60_000);
  const holdId = new ObjectId();

  const plan = await withTransaction(async (session) => {
    const planned = await planPlacement(session, {
      startDate,
      kWp,
      match: { teamIds, requirements, preferredTeamId, teamCount },
      effort,
      now,
    });
    await occupyTeamDays(
      session,
      planned.placements,
      {
        type: "hold",
        holdId,
        inquiryId: new ObjectId(inquiryId),
        expiresAt,
      },
      now
    );
    return planned;
  });
  return {
    holdId,
    teamIds: plan.teamIds.map((id) => new ObjectId(id)),
    workingDays: plan.workingDays,
    expiresAt,
    assignments: plan.assignments,
    uncovered: plan.uncovered,
  };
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
  effort?: WorkEffort | null;
  /** Only for these services of the project; [] = for all. */
  serviceKeys?: string[];
  equipmentIds?: string[];
  /** Leave out equipment that is taken instead of refusing the booking. */
  skipTakenEquipment?: boolean;
  informCustomer?: boolean;
  /** Set: every team has to confirm, except those listed. */
  confirmation?: { acceptedBy: string[] } | null;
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
 * Stores the booking for days that are already taken, inside the same
 * transaction, together with its equipment. The second active booking of an
 * Anfrage fails on a unique index (ALREADY_BOOKED).
 */
async function saveBooking(
  session: mongoose.ClientSession,
  input: {
    bookingId: mongoose.Types.ObjectId;
    inquiryId: mongoose.Types.ObjectId;
    teamIds: mongoose.Types.ObjectId[];
    days: string[];
    snapshot: BookingSnapshot;
    /** Last day of a reservation; confirmed without it. */
    reservedUntil?: string;
  },
  now: Date
): Promise<void> {
  const { bookingId, inquiryId, teamIds, days, snapshot, reservedUntil } =
    input;
  const reservationExpiresAt = reservedUntil
    ? endOfDay(reservedUntil)
    : undefined;
  const earlier = await Booking.find({ inquiryId })
    .select({ calendarSequence: 1 })
    .session(session)
    .lean<{ calendarSequence?: number }[]>();
  const equipmentIds = await occupyEquipment(
    session,
    {
      equipmentIds: snapshot.equipmentIds ?? [],
      days,
      bookingId,
      submitId: inquiryId,
      expiresAt: reservationExpiresAt,
      skipTaken: snapshot.skipTakenEquipment,
    },
    now
  );
  await orConflict(
    "ALREADY_BOOKED",
    Booking.create(
      [
        {
          _id: bookingId,
          inquiryId,
          activeInquiryId: inquiryId,
          teamIds,
          startDate: days[0],
          endDate: days[days.length - 1],
          workingDays: days,
          durationDays: days.length,
          teamCount: snapshot.teamCount,
          leadTimeWeeks: snapshot.leadTimeWeeks,
          status: reservedUntil ? "reserved" : "confirmed",
          ...(reservedUntil ? { reservedUntil, reservationExpiresAt } : {}),
          customerName: snapshot.customerName,
          phone: snapshot.phone,
          email: snapshot.email,
          address: snapshot.address,
          kWp: snapshot.kWp,
          components: snapshot.components,
          documentsUrl: snapshot.documentsUrl,
          ...assignmentFields(snapshot),
          ...(snapshot.effort ? { effort: snapshot.effort } : {}),
          ...(snapshot.serviceKeys?.length
            ? { serviceKeys: snapshot.serviceKeys }
            : {}),
          equipmentIds: equipmentIds.map((id) => new ObjectId(id)),
          informCustomer: snapshot.informCustomer ?? true,
          teamResponses: snapshot.confirmation
            ? teamIds.map((teamId) =>
                snapshot.confirmation!.acceptedBy.includes(String(teamId))
                  ? {
                      teamId,
                      status: "accepted",
                      respondedAt: now,
                      respondedBy: snapshot.createdBy,
                    }
                  : { teamId, status: "pending" }
              )
            : [],
          calendarSequence: earlier.length
            ? Math.max(...earlier.map((b) => b.calendarSequence ?? 0)) + 1
            : 0,
          createdAt: now,
          updatedAt: now,
          createdBy: snapshot.createdBy,
        },
      ],
      { session }
    )
  );
}

/**
 * Ends reservations whose time is up: the days are free, the booking is kept
 * as expired. Returns the ended ones.
 */
export async function endReservations(
  session: mongoose.ClientSession,
  filter: Record<string, unknown>,
  now: Date
): Promise<string[]> {
  const over = await Booking.find({
    ...filter,
    status: "reserved",
    reservationExpiresAt: { $lte: now },
  })
    .select({ _id: 1 })
    .session(session)
    .lean<{ _id: mongoose.Types.ObjectId }[]>();
  if (!over.length) return [];
  const ids = over.map((booking) => booking._id);
  await Booking.updateMany(
    { _id: { $in: ids } },
    {
      $set: { status: "expired", updatedAt: now },
      $unset: { activeInquiryId: "" },
    },
    { session }
  );
  await freeDays(session, ids);
  return ids.map(String);
}

/** Frees the days of the teams and the equipment of these bookings. */
async function freeDays(
  session: mongoose.ClientSession,
  bookingIds: mongoose.Types.ObjectId[]
): Promise<void> {
  if (!bookingIds.length) return;
  const filter = { bookingId: { $in: bookingIds } };
  await TeamDayOccupancy.deleteMany(filter, { session });
  await EquipmentDay.deleteMany(filter, { session });
}

/**
 * Promote a hold's day-docs into a permanent booking (drop `expiresAt` so the
 * TTL ignores them) and create the human-readable Booking record. An active
 * booking of the same Anfrage surfaces as ALREADY_BOOKED, so the UI can offer
 * "keep or change" instead of a generic failure.
 */
export async function confirmBooking({
  holdId,
  snapshot,
}: {
  holdId: string;
  snapshot: BookingSnapshot;
}): Promise<{ bookingId: mongoose.Types.ObjectId }> {
  const now = new Date();
  return withTransaction(async (session) => {
    const occ = await TeamDayOccupancy.find({
      holdId: new ObjectId(holdId),
      type: "hold",
    })
      .session(session)
      .lean<any[]>();
    if (occ.length === 0) throw new ConflictError("HOLD_EXPIRED");

    const inquiryId = occ[0].inquiryId as mongoose.Types.ObjectId;
    const bookingId = new ObjectId();
    const teamIds = Array.from(new Set(occ.map((o) => String(o.teamId)))).map(
      (id) => new ObjectId(id)
    );
    const days = Array.from(
      new Set(occ.map((o) => o.dateKey as string))
    ).sort();

    await TeamDayOccupancy.updateMany(
      { holdId: new ObjectId(holdId) },
      {
        $set: { type: "booking", bookingId },
        $unset: { expiresAt: "", holdId: "" },
      },
      { session }
    );
    await endReservations(session, { inquiryId }, now);
    await saveBooking(
      session,
      { bookingId, inquiryId, teamIds, days, snapshot },
      now
    );
    return { bookingId };
  });
}

/** What the office, a Montageteam or the customer wants to plan. */
export interface JobWish {
  submitId: string;
  startDate: string;
  /** Explicit Montagefirma(s); otherwise teams are matched by capability. */
  teamIds?: string[];
  /** Team the customer would like; must be part of the matched teams. */
  preferredTeamId?: string | null;
  createdBy?: string;
  bookedBy?: "customer" | "admin";
  /** Public funnel: enforce lead time / horizon / working day server-side. */
  enforceBookingWindow?: boolean;
  /** Surcharges the office chose. Without: as before, else as answered. */
  workFactors?: WorkFactor[] | null;
  /** Days the office set. Null: by the rules; undefined: as before. */
  fixedDays?: number | null;
  /**
   * One of several appointments: only these services of the project.
   * []: all of them; undefined: as before.
   */
  serviceKeys?: string[];
  /** Undefined: as before. */
  equipmentIds?: string[];
  informCustomer?: boolean;
  /** Plans for its own team: that team has said yes by doing so. */
  acceptedByTeamId?: string | null;
}

/**
 * Everything a booking needs besides its days: contact, size, services and
 * the values of the functions that are switched on. Derived from the Anfrage,
 * never from the request. `previous`: the booking that is moved.
 */
async function loadJob(wish: JobWish, previous?: any) {
  const submit = await Submit.findById(wish.submitId).lean<any>();
  if (!submit) throw new Error("SUBMIT_NOT_FOUND");
  const fields = await loadJobFields(submit);
  // Anfragen entered by hand may have no address yet; a clear answer instead
  // of failing on the required fields of the booking.
  if (!fields.address) throw new Error("ADDRESS_MISSING");
  const serviceKeys: string[] =
    wish.serviceKeys ?? previous?.serviceKeys?.map(String) ?? [];
  const work = await projectWork(submit, serviceKeys);
  const { requirements } = work;
  const cfg = await getConfig();
  if (wish.enforceBookingWindow) {
    assertInBookingWindow(wish.startDate, fields.components, cfg);
  }

  const [options, hasEquipment, asksTeams] = await Promise.all([
    effortOptions(work, cfg.surcharges),
    isFeatureOn("equipment"),
    isFeatureOn("teamConfirmation"),
  ]);
  const effort = effortOf(work, options, {
    factors:
      wish.workFactors ??
      previous?.effort?.parts?.map((part: any) => part.factor),
    fixedDays:
      wish.fixedDays === undefined
        ? (previous?.effort?.fixedDays ?? null)
        : wish.fixedDays,
  });
  const before = (previous?.equipmentIds ?? []).map(String) as string[];
  const equipmentIds = hasEquipment ? (wish.equipmentIds ?? before) : [];
  if (wish.equipmentIds) await assertUsableEquipment(equipmentIds, before);

  const snapshot = {
    leadTimeWeeks: leadTimeWeeks(fields.components, cfg),
    customerName: fields.customerName,
    phone: fields.phone,
    email: fields.email,
    address: fields.address,
    kWp: fields.kWp,
    components: fields.components,
    createdBy: wish.createdBy,
    requirements: requirements.keys,
    labels: requirements.labels,
    preferredTeamId: wish.preferredTeamId,
    bookedBy: wish.bookedBy ?? "admin",
    effort,
    // Those the project has no longer are not kept.
    serviceKeys: serviceKeys.filter((key) =>
      work.parts.some((part) => part.key === key)
    ),
    equipmentIds,
    // Customers do not know the equipment: the office sorts it out.
    skipTakenEquipment: wish.bookedBy === "customer",
    informCustomer: wish.informCustomer ?? previous?.informCustomer ?? true,
    confirmation: asksTeams
      ? { acceptedBy: wish.acceptedByTeamId ? [wish.acceptedByTeamId] : [] }
      : null,
  } satisfies Omit<BookingSnapshot, "teamCount">;
  return { fields, requirements, effort, snapshot };
}

/**
 * Admin one-shot: schedule an existing Submit onto a team/start day. Derives
 * kWp / components / contact from the Submit's funnel data, holds the days, then
 * confirms — making the calendar useful before any customer-facing flow exists.
 */
export async function scheduleSubmit(
  wish: JobWish
): Promise<{ bookingId: mongoose.Types.ObjectId }> {
  const { submitId, startDate, teamIds, preferredTeamId } = wish;
  const job = await loadJob(wish);

  // Fail fast — otherwise the hold below would be created and then linger
  // (blocking the days for holdTtlMinutes) when confirm hits ALREADY_BOOKED.
  if (await Booking.exists({ inquiryId: submitId, ...activeBookings() })) {
    throw new ConflictError("ALREADY_BOOKED");
  }

  const hold = await createHold({
    inquiryId: submitId,
    startDate,
    kWp: job.fields.kWp,
    components: job.fields.components,
    teamIds,
    requirements: job.requirements.keys,
    preferredTeamId,
    effort: job.effort,
  });

  try {
    return await confirmBooking({
      holdId: String(hold.holdId),
      snapshot: {
        ...job.snapshot,
        teamCount: hold.teamIds.length,
        assignments: hold.assignments,
        uncovered: hold.uncovered,
      },
    });
  } catch (e) {
    // Free the days right away instead of waiting for the TTL to expire.
    await releaseHold(String(hold.holdId)).catch(() => undefined);
    throw e;
  }
}

/**
 * An appointment that was made elsewhere (dataImport/): exactly these days
 * for this team, whatever the rules for new ones say. Nobody is written to,
 * and the team is not asked. Throws ConflictError if the team is busy or the
 * project has an appointment already.
 */
export async function takeOverBooking({
  bookingId,
  submitId,
  teamId,
  days,
  createdBy,
  importId,
}: {
  bookingId: string;
  submitId: string;
  teamId: string;
  days: readonly string[];
  createdBy: string;
  importId: string;
}): Promise<void> {
  const job = await loadJob({
    submitId,
    startDate: days[0],
    createdBy,
    informCustomer: false,
  });
  const now = new Date();
  await withTransaction(async (session) => {
    const ids = {
      bookingId: new ObjectId(bookingId),
      inquiryId: new ObjectId(submitId),
    };
    await occupyTeamDays(
      session,
      [{ teamId, endDate: days[days.length - 1], workingDays: [...days] }],
      { type: "booking", ...ids },
      now
    );
    await saveBooking(
      session,
      {
        ...ids,
        teamIds: [new ObjectId(teamId)],
        days: [...days],
        snapshot: {
          ...job.snapshot,
          equipmentIds: [],
          confirmation: null,
          teamCount: 1,
          assignments: [],
          uncovered: [],
        },
      },
      now
    );
    await Booking.updateOne(
      { _id: bookingId },
      { $set: { importId: new ObjectId(importId) } },
      { session }
    );
  });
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

/** The confirmed or reserved booking of an inquiry, or null. */
export async function getSubmitBooking(
  submitId: string,
  now: Date = new Date()
) {
  return Booking.findOne({
    inquiryId: new ObjectId(submitId),
    ...activeBookings(now),
  }).lean<any>();
}

export interface PlacedBooking {
  bookingId: mongoose.Types.ObjectId;
  /** The booking it replaces, for „bisher“ in the mails. */
  previousId: mongoose.Types.ObjectId | null;
}

/**
 * Takes the days and stores the booking in one transaction. An active booking
 * of the Anfrage gives way in the same step (`mayReplace`), so the slot is
 * never briefly unbooked and the new days may overlap the old ones.
 */
async function placeAtOnce(
  wish: JobWish,
  {
    reservedUntil,
    mayReplace,
  }: { reservedUntil?: string; mayReplace: boolean },
  now: Date
): Promise<PlacedBooking> {
  const { submitId, startDate, teamIds, preferredTeamId } = wish;
  const inquiryId = new ObjectId(submitId);
  const job = await loadJob(wish, await getSubmitBooking(submitId, now));
  const bookingId = new ObjectId();

  return withTransaction(async (session) => {
    await endReservations(session, { inquiryId }, now);
    const existing = await Booking.find({
      inquiryId,
      status: { $in: ["confirmed", "reserved"] },
    }).session(session);
    if (
      existing.length &&
      (!mayReplace ||
        // A fixed appointment never becomes a reservation that can run out.
        (reservedUntil && existing.some((b) => b.status === "confirmed")))
    ) {
      throw new ConflictError("ALREADY_BOOKED");
    }
    for (const booking of existing) {
      booking.status = "cancelled";
      booking.activeInquiryId = undefined;
      booking.updatedAt = now;
      await booking.save({ session });
    }
    await freeDays(
      session,
      existing.map((b) => b._id)
    );

    // Teams fill the gaps around any other bookings.
    const plan = await planPlacement(session, {
      startDate,
      kWp: job.fields.kWp,
      match: {
        teamIds,
        requirements: job.requirements.keys,
        preferredTeamId,
      },
      effort: job.effort,
      now,
    });
    if (
      reservedUntil &&
      (!isDayKey(reservedUntil) ||
        reservedUntil < todayKey(now) ||
        reservedUntil >= plan.workingDays[0])
    ) {
      throw new Error("INVALID_RESERVATION_END");
    }
    await occupyTeamDays(
      session,
      plan.placements,
      {
        type: reservedUntil ? "hold" : "booking",
        bookingId,
        inquiryId,
        ...(reservedUntil ? { expiresAt: endOfDay(reservedUntil) } : {}),
      },
      now
    );
    await saveBooking(
      session,
      {
        bookingId,
        inquiryId,
        teamIds: plan.teamIds.map((id) => new ObjectId(id)),
        days: plan.workingDays,
        snapshot: {
          ...job.snapshot,
          teamCount: plan.teamIds.length,
          assignments: plan.assignments,
          uncovered: plan.uncovered,
        },
        reservedUntil,
      },
      now
    );
    return { bookingId, previousId: existing[0]?._id ?? null };
  });
}

/**
 * Re-schedule a Submit onto a new start day (see placeAtOnce). A reservation
 * may stay one (`reservedUntil`), or becomes fixed without it.
 */
export const rescheduleSubmit = (
  { reservedUntil, ...wish }: JobWish & { reservedUntil?: string },
  now: Date = new Date()
): Promise<PlacedBooking> =>
  placeAtOnce(wish, { reservedUntil, mayReplace: true }, now);

/**
 * „Eine Woche halten“: takes the days until the end of `reservedUntil`, a day
 * before the Montage begins. `confirmHold` (calendar/confirmHold.ts) makes it
 * fixed; else the days are free again after that, by the clock and without
 * any background task.
 */
export const reserveSubmit = (
  { reservedUntil, ...wish }: JobWish & { reservedUntil: string },
  now: Date = new Date()
): Promise<PlacedBooking> =>
  placeAtOnce(wish, { reservedUntil, mayReplace: false }, now);

/**
 * Cancel a booking and free its days. `wasActive`: false if it was cancelled
 * or had run out before, so nobody gets a second mail.
 */
export async function cancelBooking(
  bookingId: string,
  now: Date = new Date()
): Promise<{ ok: true; wasActive: boolean; submitId: string }> {
  return withTransaction(async (session) => {
    const booking = await Booking.findById(bookingId).session(session);
    if (!booking) throw new Error("BOOKING_NOT_FOUND");
    const wasActive = isActiveBooking(booking, now);
    if (booking.status === "confirmed" || booking.status === "reserved") {
      booking.status = wasActive ? "cancelled" : "expired";
      booking.activeInquiryId = undefined;
      // The cancelled calendar file has to be newer than the one it cancels.
      booking.calendarSequence = (booking.calendarSequence ?? 0) + 1;
      booking.updatedAt = now;
      await booking.save({ session });
    }
    await freeDays(session, [booking._id]);
    return { ok: true, wasActive, submitId: String(booking.inquiryId) };
  });
}

/**
 * Delete a Submit together with everything stored about it (the list is in
 * platform/submitDeletion.ts) and everything it occupies
 * in the Montagekalender: its bookings (confirmed and cancelled — they carry
 * the customer's contact data) and all team-day docs (booking days and open
 * holds), so the days become bookable again. One transaction, so a failure
 * never leaves orphaned slots or a half-deleted inquiry. Its uploaded files
 * go in the night after (storage/fileRemoval.ts).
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
    for (const step of SUBMIT_DELETION_STEPS) {
      await step.run(inquiryId, session);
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
  const now = new Date();
  try {
    return await withTransaction(async (session) => {
      const booking = await Booking.findById(bookingId).session(session);
      if (!booking || !isActiveBooking(booking, now)) {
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

      await dropExpiredDays(
        session,
        booking.workingDays.map((dateKey: string) => ({
          teamId: new ObjectId(toTeamId),
          dateKey,
        })),
        now
      );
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
      // The new team has not said yes to anything yet.
      if (booking.teamResponses?.length) {
        booking.teamResponses = [
          ...booking.teamResponses.filter(
            (response: any) => String(response.teamId) !== String(fromTeamId)
          ),
          { teamId: new ObjectId(toTeamId), status: "pending" },
        ];
      }
      booking.calendarSequence = (booking.calendarSequence ?? 0) + 1;
      booking.updatedAt = now;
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
  const docs = days.map((dateKey) => ({
    teamId: new ObjectId(teamId),
    dateKey,
    type: "block" as const,
    reason,
    source: "manual" as const,
  }));
  // All-or-nothing: a single taken day must not leave half the range blocked.
  const created = await withTransaction(async (session) => {
    await dropExpiredDays(session, docs, new Date());
    const res = await orConflict(
      "SLOT_TAKEN",
      TeamDayOccupancy.insertMany(docs, { ordered: true, session })
    );
    return res.length;
  });
  return { created };
}

/** Remove a single block occupancy doc by its id. */
export async function deleteBlock(occupancyId: string): Promise<{ ok: true }> {
  await TeamDayOccupancy.deleteOne({
    _id: new ObjectId(occupancyId),
    type: "block",
  });
  return { ok: true };
}
