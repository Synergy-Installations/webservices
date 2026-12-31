import { NextRequest } from "next/server";
import {
  type Availability,
  nextDay,
  parseAvailability,
} from "@com.synergy/frontend-backend-dashboard/portal/availability";
import {
  dayStates,
  loadAvailability,
  saveAvailability,
} from "@com.synergy/frontend-backend-dashboard/portal/crewStore";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { openGuestSide } from "../../_guests";
import { failed, readJsonBody } from "../../_submitWrite";
import { recordSettings, refuse } from "../../settings/_settings";

/** As others would see it, for four weeks. */
const PREVIEW_DAYS = 27;

async function answer(value: Availability) {
  const today = todayInVienna();
  return json({
    success: true,
    data: {
      ...value,
      days: await dayStates(today, nextDay(today, PREVIEW_DAYS), value),
    },
  });
}

async function handleGet(req: NextRequest) {
  const gate = await openGuestSide(req);
  if ("error" in gate) return gate.error;
  try {
    return await answer(await loadAvailability());
  } catch (error) {
    return failed(error);
  }
}

async function handlePut(req: NextRequest) {
  const gate = await openGuestSide(req);
  if ("error" in gate) return gate.error;
  const parsed = parseAvailability(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const before = await loadAvailability();
    await saveAvailability(parsed.value);
    // Letting others look is a release; the numbers are daily work.
    await recordSettings(gate.ctx, "availability", [
      {
        key: "Verfügbarkeit für Auftraggeber sichtbar",
        before: before.isShared,
        after: parsed.value.isShared,
      },
    ]);
    return await answer(parsed.value);
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut, { inReadOnly: true });
