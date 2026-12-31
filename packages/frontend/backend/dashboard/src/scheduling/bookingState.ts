/**
 * Which bookings count. A reservation is over the moment its time is up, not
 * when a background task marks it: everything that reads or books goes by the
 * clock. Pure, also for the browser.
 */
import type { BookingStatus } from "../db/models/booking";

interface BookingTime {
  status?: BookingStatus | string;
  reservationExpiresAt?: Date | string | null;
}

/** Mongo filter: confirmed, or reserved and still in time. */
export const activeBookings = (now: Date = new Date()) => ({
  $or: [
    { status: "confirmed" },
    { status: "reserved", reservationExpiresAt: { $gt: now } },
  ],
});

export const isReserved = (
  booking: BookingTime | null | undefined,
  now: Date = new Date()
): boolean =>
  booking?.status === "reserved" &&
  !!booking.reservationExpiresAt &&
  new Date(booking.reservationExpiresAt) > now;

export const isActiveBooking = (
  booking: BookingTime | null | undefined,
  now: Date = new Date()
): boolean => booking?.status === "confirmed" || isReserved(booking, now);

/** Mongo filter for days of teams and equipment that are really taken. */
export const stillTaken = (now: Date = new Date()) => ({
  expiresAt: { $not: { $lte: now } },
});
