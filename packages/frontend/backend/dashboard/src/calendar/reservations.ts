/**
 * What happens to reservations over time: the reminder before the end, the
 * end itself and its mails. Nothing here decides whether a day is free —
 * that goes by the clock (scheduling/bookingState.ts) — so a background task
 * that is late or missing only delays the mails. Server only.
 */
import Booking from "../db/models/booking";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import { endReservations } from "../scheduling/booking";
import { activeBookings } from "../scheduling/bookingState";
import { addDays, todayKey } from "../scheduling/dates";
import { withTransaction } from "../scheduling/transaction";
import { BookingMailKind, sendBookingMails } from "./sendBookingMails";

/** After that nobody needs to hear any more that a reservation ended. */
const NOTICE_DAYS = 3;
/** Per run, so that a request never waits for hundreds of mails. */
const MAX_PER_RUN = 25;

/**
 * The last day of a new reservation: `holdDays` from today, at the latest the
 * day before the Montage begins. Null if that is no longer possible.
 */
export function defaultReservationEnd(
  startDate: string,
  holdDays: number,
  now: Date = new Date()
): string | null {
  const today = todayKey(now);
  if (startDate <= today) return null;
  const end = addDays(today, holdDays);
  return end < startDate ? end : addDays(startDate, -1);
}

/** The day the reminder goes out; null if the reservation is shorter. */
export function reminderDay(
  booking: { reservedUntil: string; createdAt: Date },
  daysBefore: number
): string | null {
  const day = addDays(booking.reservedUntil, -daysBefore);
  return day > todayKey(new Date(booking.createdAt)) ? day : null;
}

/** Marks reservations whose time is up as expired and frees their days. */
export const releaseExpired = (now: Date = new Date()): Promise<string[]> =>
  withTransaction((session) => endReservations(session, {}, now));

/** Tells everyone about reservations that ran out, each once. */
export async function sendExpiryNotices(
  now: Date = new Date()
): Promise<number> {
  const ended = await Booking.find({
    status: "expired",
    expiredNoticeAt: { $exists: false },
    reservationExpiresAt: { $gt: new Date(+now - NOTICE_DAYS * 86_400_000) },
  })
    .select({ _id: 1 })
    .limit(MAX_PER_RUN)
    .lean<{ _id: unknown }[]>();
  return sendOnce(ended, "expiredNoticeAt", "expired", now);
}

/** Reminds of reservations that end soon, each once. */
export async function sendReservationReminders(
  now: Date = new Date()
): Promise<number> {
  const { reminderDaysBefore } = await featureConfig("bookingHold");
  const reserved = await Booking.find({
    status: "reserved",
    reservationExpiresAt: { $gt: now },
    reservationRemindedAt: { $exists: false },
    reservedUntil: { $lte: addDays(todayKey(now), reminderDaysBefore) },
  })
    .select({ reservedUntil: 1, createdAt: 1 })
    .limit(MAX_PER_RUN)
    .lean<{ _id: unknown; reservedUntil: string; createdAt: Date }[]>();
  const due = reserved.filter((booking) =>
    reminderDay(booking, reminderDaysBefore)
  );
  return sendOnce(due, "reservationRemindedAt", "reminder", now);
}

/**
 * Two servers may do this at the same time: whoever sets the mark sends the
 * mail. If nobody could be reached, the mark is removed for the next run.
 */
async function sendOnce(
  bookings: readonly { _id: unknown }[],
  mark: "expiredNoticeAt" | "reservationRemindedAt",
  kind: BookingMailKind,
  now: Date
): Promise<number> {
  if (!bookings.length || !(await isFeatureOn("bookingMails"))) return 0;
  let done = 0;
  for (const { _id } of bookings) {
    const claimed = await Booking.updateOne(
      { _id, [mark]: { $exists: false } },
      { $set: { [mark]: now } }
    );
    if (!claimed.modifiedCount) continue;
    // Planned anew in the meantime: that mail says it all.
    if (kind === "expired" && (await hasNewBooking(_id, now))) continue;
    const { sent, failed } = await sendBookingMails(String(_id), { kind });
    if (failed && !sent) {
      await Booking.updateOne({ _id }, { $unset: { [mark]: "" } });
    } else done++;
  }
  return done;
}

async function hasNewBooking(id: unknown, now: Date): Promise<boolean> {
  const ended = await Booking.findById(id).select({ inquiryId: 1 }).lean<any>();
  return !!(await Booking.exists({
    inquiryId: ended?.inquiryId,
    ...activeBookings(now),
  }));
}

/** Everything that is due; for the background task. */
export async function tendReservations(now: Date = new Date()) {
  const released = await releaseExpired(now);
  const notices = await sendExpiryNotices(now);
  const reminders = await sendReservationReminders(now);
  return { released: released.length, notices, reminders };
}
