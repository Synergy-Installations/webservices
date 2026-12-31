import {
  requireRoom,
  type Room,
} from "@com.synergy/frontend-backend-dashboard/billing/limits";
import { json } from "./_auth";

/**
 * Ends a route when the subscription of the company has no room left. After
 * the rights, before anything is saved:
 *
 *   const full = await refuseWithoutRoom("projects");
 *   if (full) return full;
 */
export async function refuseWithoutRoom(
  room: Room,
  amount?: number
): Promise<Response | null> {
  const full = await requireRoom(room, amount);
  return (
    full &&
    json(
      { success: false, error: full.message, code: "LIMIT_REACHED", room },
      409
    )
  );
}
