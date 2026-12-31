import { emitEvent } from "../platform/events";
import type { EventSubject } from "../platform/eventNames";

/** A Montagetermin was planned, or moved if it replaces another one. */
export const emitPlaced = (
  { bookingId, previousId }: { bookingId: unknown; previousId?: unknown },
  about: EventSubject
): Promise<void> =>
  previousId
    ? emitEvent("bookingMoved", {
        ...about,
        bookingId: String(bookingId),
        previousId: String(previousId),
      })
    : emitEvent("bookingCreated", { ...about, bookingId: String(bookingId) });
