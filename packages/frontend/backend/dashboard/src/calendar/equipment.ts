/**
 * Geräte: which appointment has Gerüst, Kran or Anhänger on which day. Like
 * the teams, each is given away once per day by a unique index
 * (db/models/equipmentDay.ts); what is read here only names the conflict
 * before it happens. Server only.
 */
import mongoose from "mongoose";
import Booking from "../db/models/booking";
import Equipment from "../db/models/equipment";
import EquipmentDay from "../db/models/equipmentDay";
import { formatDay } from "../platform/inputs";
import { activeBookings, stillTaken } from "../scheduling/bookingState";
import {
  ConflictError,
  orConflict,
  withTransaction,
} from "../scheduling/transaction";
import type { EquipmentEntry } from "./equipmentList";

const { ObjectId } = mongoose.Types;

/** „Kran ist am 12.01.2027 und 13.01.2027 schon vergeben.“ */
export function describeTaken(
  taken: readonly { name: string; days: readonly string[] }[]
): string {
  return taken
    .map(({ name, days }) => {
      const list = [...days].sort().map(formatDay);
      const last = list.pop();
      return `${name} ist am ${list.length ? `${list.join(", ")} und ${last}` : last} schon vergeben.`;
    })
    .join(" ");
}

/**
 * All equipment by name. With `days`: `takenOn` says on which of them it is
 * given to another Anfrage than `submitId`.
 */
export async function listEquipment(
  { days = [], submitId }: { days?: string[]; submitId?: string | null } = {},
  now: Date = new Date()
): Promise<EquipmentEntry[]> {
  const [equipment, taken] = await Promise.all([
    Equipment.find({}).sort({ name: 1 }).lean<any[]>(),
    days.length
      ? EquipmentDay.find({
          dateKey: { $in: days },
          ...stillTaken(now),
          ...(submitId ? { submitId: { $ne: new ObjectId(submitId) } } : {}),
        })
          .select({ equipmentId: 1, dateKey: 1 })
          .lean<any[]>()
      : [],
  ]);
  return equipment.map((entry) => ({
    _id: String(entry._id),
    name: entry.name,
    color: entry.color,
    active: entry.active,
    takenOn: taken
      .filter((day) => String(day.equipmentId) === String(entry._id))
      .map((day) => day.dateKey)
      .sort(),
  }));
}

/**
 * Takes the equipment for the days of a booking, inside its transaction, and
 * returns what it got. Taken by somebody else: refused with a sentence that
 * names it (EQUIPMENT_TAKEN), or left out with `skipTaken`.
 */
export async function occupyEquipment(
  session: mongoose.ClientSession,
  input: {
    equipmentIds: readonly string[];
    days: readonly string[];
    bookingId: mongoose.Types.ObjectId;
    submitId: mongoose.Types.ObjectId;
    /** Reservation: free again after that. */
    expiresAt?: Date;
    skipTaken?: boolean;
  },
  now: Date
): Promise<string[]> {
  const wanted = Array.from(new Set(input.equipmentIds.map(String)));
  if (!wanted.length || !input.days.length) return [];
  const claim = {
    equipmentId: { $in: wanted.map((id) => new ObjectId(id)) },
    dateKey: { $in: [...input.days] },
  };
  await EquipmentDay.deleteMany(
    { ...claim, expiresAt: { $lte: now } },
    { session }
  );
  const taken = await EquipmentDay.find(claim).session(session).lean<any[]>();
  if (taken.length && !input.skipTaken) {
    const names = await Equipment.find({
      _id: { $in: taken.map((day) => day.equipmentId) },
    })
      .select({ name: 1 })
      .session(session)
      .lean<any[]>();
    throw new ConflictError(
      "EQUIPMENT_TAKEN",
      describeTaken(
        names.map(({ _id, name }) => ({
          name,
          days: taken
            .filter((day) => String(day.equipmentId) === String(_id))
            .map((day) => day.dateKey),
        }))
      )
    );
  }
  const got = wanted.filter(
    (id) => !taken.some((day) => String(day.equipmentId) === id)
  );
  if (!got.length) return [];
  await orConflict(
    "EQUIPMENT_TAKEN",
    EquipmentDay.insertMany(
      got.flatMap((id) =>
        input.days.map((dateKey) => ({
          equipmentId: new ObjectId(id),
          dateKey,
          bookingId: input.bookingId,
          submitId: input.submitId,
          ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
        }))
      ),
      { session, ordered: true }
    )
  );
  return got;
}

/**
 * Only equipment that exists and is still used (`keep`: already on the
 * appointment, may have been retired since). Throws EQUIPMENT_NOT_FOUND.
 */
export async function assertUsableEquipment(
  ids: readonly string[],
  keep: readonly unknown[] = []
): Promise<void> {
  if (!ids.length) return;
  const found = await Equipment.find({ _id: { $in: ids } })
    .select({ active: 1 })
    .lean<any[]>();
  const kept = keep.map(String);
  const isUsable = ids.every((id) =>
    found.some(
      (entry) =>
        String(entry._id) === id && (entry.active || kept.includes(id))
    )
  );
  if (!isUsable) throw new Error("EQUIPMENT_NOT_FOUND");
}

/** Changes the equipment of an appointment that stays where it is. */
export async function setBookingEquipment(
  bookingId: string,
  equipmentIds: string[],
  now: Date = new Date()
): Promise<void> {
  await withTransaction(async (session) => {
    const booking = await Booking.findOne({
      _id: new ObjectId(bookingId),
      ...activeBookings(now),
    }).session(session);
    if (!booking) throw new Error("BOOKING_NOT_FOUND");
    await assertUsableEquipment(equipmentIds, booking.equipmentIds);
    await EquipmentDay.deleteMany({ bookingId: booking._id }, { session });
    const got = await occupyEquipment(
      session,
      {
        equipmentIds,
        days: booking.workingDays,
        bookingId: booking._id,
        submitId: booking.inquiryId,
        expiresAt: booking.reservationExpiresAt,
      },
      now
    );
    booking.equipmentIds = got.map((id) => new ObjectId(id));
    booking.updatedAt = now;
    await booking.save({ session });
  });
}
