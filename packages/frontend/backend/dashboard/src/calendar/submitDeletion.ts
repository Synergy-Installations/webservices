import EquipmentDay from "../db/models/equipmentDay";
import { deleteBy, type DeletionStep } from "../platform/deletionStep";

/**
 * What the calendar stores about an Anfrage and goes when it is deleted.
 * Bookings and team days are freed in scheduling/booking.ts.
 * Add with `deleteBy(Model)`.
 */
export const CALENDAR_DELETION: readonly DeletionStep[] = [
  deleteBy(EquipmentDay),
];
