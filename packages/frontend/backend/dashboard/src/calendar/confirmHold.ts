/**
 * The customer has ordered: the reserved Montagetermin becomes fixed.
 *
 * For the office (button „Termin fix machen“) and for an accepted offer.
 * Contract:
 * - Call it with the id of the Anfrage, after `dbConnect`, once the order is
 *   stored. It checks no rights and no switch: an appointment that was
 *   reserved is honoured, even if reserving has been switched off since.
 * - Without a reservation nothing happens ("none"), so it can always be
 *   called. Calling it twice does no harm ("already-confirmed").
 * - "expired": the reservation had run out by then. The days may be taken by
 *   somebody else, so nothing is booked; the office has to choose again.
 * - Customer, Montageteam and office get their mails, as for any booking.
 *   A mail that fails never makes it throw; database errors do.
 */
import mongoose from "mongoose";
import Booking from "../db/models/booking";
import EquipmentDay from "../db/models/equipmentDay";
import TeamDayOccupancy from "../db/models/teamDayOccupancy";
import { withTransaction } from "../scheduling/transaction";
import { sendBookingMails } from "./sendBookingMails";

export type ConfirmHoldResult =
  | { result: "none" }
  | {
      result: "confirmed" | "already-confirmed" | "expired";
      bookingId: string;
      /** "YYYY-MM-DD" */
      startDate: string;
      endDate: string;
      /** Only with "confirmed": somebody did not get the mail. */
      mailsFailed?: boolean;
    };

export async function confirmHold(
  submitId: string,
  now: Date = new Date(),
  /** Clerk id of who confirmed it, if somebody of us did. */
  byUserId?: string
): Promise<ConfirmHoldResult> {
  const answer = await fixReservation(submitId, now);
  if (answer.result !== "confirmed") return answer;
  const { failed } = await sendBookingMails(answer.bookingId, {
    kind: "booked",
    byUserId,
  });
  return { ...answer, mailsFailed: failed > 0 };
}

const fixReservation = (
  submitId: string,
  now: Date
): Promise<ConfirmHoldResult> =>
  withTransaction(async (session) => {
    const booking = await Booking.findOne({
      inquiryId: new mongoose.Types.ObjectId(submitId),
      status: { $in: ["confirmed", "reserved"] },
    }).session(session);
    if (!booking) return { result: "none" };
    const answer = {
      bookingId: String(booking._id),
      startDate: booking.startDate as string,
      endDate: booking.endDate as string,
    };
    if (booking.status === "confirmed") {
      return { result: "already-confirmed", ...answer };
    }
    if (booking.reservationExpiresAt <= now) {
      return { result: "expired", ...answer };
    }

    const filter = { bookingId: booking._id };
    // The clock of the database decides when days are removed; without all of
    // them this would be an appointment that takes no days.
    const days = await TeamDayOccupancy.find(filter)
      .select({ _id: 1 })
      .session(session)
      .lean();
    if (days.length < booking.workingDays.length) {
      return { result: "expired", ...answer };
    }
    await TeamDayOccupancy.updateMany(
      filter,
      { $set: { type: "booking" }, $unset: { expiresAt: "" } },
      { session }
    );
    await EquipmentDay.updateMany(
      filter,
      { $unset: { expiresAt: "" } },
      { session }
    );
    booking.status = "confirmed";
    booking.reservedUntil = undefined;
    booking.reservationExpiresAt = undefined;
    booking.updatedAt = now;
    await booking.save({ session });
    return { result: "confirmed", ...answer };
  });
