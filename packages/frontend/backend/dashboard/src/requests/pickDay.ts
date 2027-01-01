/**
 * A day somebody picks for the Montage is reserved for them, like one the
 * office reserves. Whether it is still free is asked again in this moment.
 * Server only.
 */
import { emitPlaced } from "../calendar/bookingEvents";
import { defaultReservationEnd } from "../calendar/reservationDays";
import { sendPlacedMails } from "../calendar/sendBookingMails";
import { featureConfig, isFeatureOn } from "../platform/featureStore";
import {
  cancelBooking,
  getSubmitBooking,
  type PlacedBooking,
  rescheduleSubmit,
  reserveSubmit,
} from "../scheduling/booking";
import { ConflictError } from "../scheduling/transaction";
import { RequestProblem } from "./requestStore";

const TAKEN =
  "Dieser Termin ist inzwischen vergeben. Bitte einen anderen Tag wählen.";
const FIXED =
  "Ihr Termin steht schon fest. Wenn er nicht passt, schreiben Sie uns bitte.";

/** What the planning throws that the customer cannot do anything about. */
const NOT_NOW =
  "Der Tag lässt sich gerade nicht vormerken. Bitte einen anderen wählen oder uns schreiben.";

export interface PickedDay {
  placed: PlacedBooking;
  /** Once the answer is stored: mails and events. */
  tell: () => Promise<void>;
  /** The answer could not be stored: as if nothing had happened. */
  undo: () => Promise<void>;
}

/** Null: days are only wishes here, the office plans. */
export async function reserveDay(
  submitId: string,
  day: string,
  actor: { userId: string; dbUserId: string }
): Promise<PickedDay | null> {
  if (!(await isFeatureOn("bookingHold"))) return null;
  const { holdDays } = await featureConfig("bookingHold");
  const reservedUntil = defaultReservationEnd(day, holdDays);
  if (!reservedUntil) throw new RequestProblem(TAKEN);
  const before = await getSubmitBooking(submitId);
  if (before?.startDate === day && before.status === "reserved") return null;
  // What the office planned or has confirmed stays.
  if (
    before &&
    (before.status !== "reserved" || before.bookedBy !== "customer")
  ) {
    throw new RequestProblem(FIXED);
  }
  const wish = {
    submitId,
    startDate: day,
    createdBy: actor.userId,
    bookedBy: "customer" as const,
    reservedUntil,
  };
  let placed: PlacedBooking;
  try {
    placed = await (before ? rescheduleSubmit(wish) : reserveSubmit(wish));
  } catch (error) {
    if (error instanceof ConflictError) throw new RequestProblem(TAKEN);
    console.error("REQUEST_DAY_NOT_RESERVED", submitId, error);
    throw new RequestProblem(NOT_NOW);
  }
  return {
    placed,
    tell: async () => {
      await emitPlaced(placed, { submitId, byUserId: actor.dbUserId });
      await sendPlacedMails(placed, { byUserId: actor.userId }).catch((error) =>
        console.error("REQUEST_DAY_MAILS_FAILED", submitId, error)
      );
    },
    undo: async () => {
      // The day they had before is theirs again, if it can be.
      const earlier =
        before && defaultReservationEnd(before.startDate, holdDays);
      if (before && earlier) {
        await rescheduleSubmit({
          ...wish,
          startDate: before.startDate,
          reservedUntil: earlier,
        });
        return;
      }
      await cancelBooking(String(placed.bookingId));
    },
  };
}
