import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  AccessContext,
  canReadSubmit,
  isSubmitOwner,
  SubmitAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import { parseEquipmentIds } from "@com.synergy/frontend-backend-dashboard/calendar/equipmentList";
import type { MailCount } from "@com.synergy/frontend-backend-dashboard/calendar/sendBookingMails";
import {
  ConflictError,
  type JobWish,
} from "@com.synergy/frontend-backend-dashboard/montageBooking";
import {
  parseTeamId,
  parseTeamIds,
} from "@com.synergy/frontend-backend-dashboard/montageAvailability";
import {
  isDayKey,
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { isSampleProject } from "@com.synergy/frontend-backend-dashboard/portal/isSample";
import { NOT_IN_SAMPLE } from "@com.synergy/frontend-backend-dashboard/portal/sampleRules";
import {
  parseFixedDays,
  parseWorkFactors,
} from "@com.synergy/frontend-backend-dashboard/scheduling/duration";
import { isServiceKey } from "@com.synergy/frontend-backend-dashboard/services/definition";
import { getClerkEmailAddresses, json } from "../_auth";
import { requireFeature } from "../_features";
import { badRequest, failed, forbidden, notFound } from "../_submitWrite";

/** What the planning functions throw on purpose, with the HTTP status. */
const KNOWN: Record<string, number> = {
  SUBMIT_NOT_FOUND: 404,
  BOOKING_NOT_FOUND: 404,
  TEAM_NOT_FOUND: 404,
  ADDRESS_MISSING: 400,
  EQUIPMENT_NOT_FOUND: 400,
  FROM_TEAM_NOT_IN_BOOKING: 400,
  INVALID_EQUIPMENT: 400,
  INVALID_RESERVATION_END: 400,
  INVALID_TEAMS: 400,
};

/**
 * The answer to a failed planning step: a code the page has a sentence for,
 * `message` if there is more to say (which equipment is taken and when).
 */
export function bookingFailed(error: unknown): Response {
  if (error instanceof ConflictError) {
    return json(
      { success: false, error: error.code, message: error.detail },
      409
    );
  }
  const code = error instanceof Error ? error.message : "";
  return KNOWN[code]
    ? json({ success: false, error: code }, KNOWN[code])
    : failed(error);
}

/** `mailsFailed` tells the page that somebody has to be called. */
export const booked = (
  bookingId: unknown,
  { failed: mailsFailed }: MailCount,
  status = 201
) =>
  json(
    {
      success: true,
      data: { bookingId: String(bookingId), mailsFailed: mailsFailed > 0 },
    },
    status
  );

/** Unticked „Kunden informieren“; without the box the customer is informed. */
export const informsCustomer = (body: unknown): boolean =>
  !isObject(body) || body.informCustomer !== false;

/**
 * Services of the project this appointment is for: [] for all of them,
 * undefined if nobody said anything.
 */
export function parseServiceKeys(value: unknown): string[] | undefined {
  const list =
    typeof value === "string"
      ? value.split(",")
      : Array.isArray(value)
        ? value
        : null;
  return list
    ? Array.from(new Set(list)).filter(isServiceKey).slice(0, 30)
    : undefined;
}

export type PlanRequest = JobWish & { reservedUntil?: string };

/**
 * { submitId, startDate, teamIds, preferredTeamId, reservedUntil,
 *   workFactors, fixedDays, serviceKeys, equipmentIds, informCustomer } from the office or
 * a Montageteam, checked. A Monteur may only reserve, only for the own team
 * and only for an Anfrage they take part in — the customer books elsewhere.
 */
export async function readPlan(
  ctx: AccessContext,
  body: unknown
): Promise<PlanRequest | { error: Response }> {
  if (
    !isObject(body) ||
    !isDocumentId(body.submitId) ||
    !isDayKey(body.startDate)
  ) {
    return { error: badRequest("submitId and startDate required") };
  }
  if (await isSampleProject(body.submitId)) {
    return { error: json({ success: false, error: NOT_IN_SAMPLE }, 409) };
  }
  const reservedUntil =
    typeof body.reservedUntil === "string" ? body.reservedUntil : undefined;
  if (reservedUntil) {
    const off = await requireFeature("bookingHold");
    if (off) return { error: off };
  }
  const plan: PlanRequest = {
    submitId: body.submitId,
    startDate: body.startDate,
    createdBy: ctx.userId,
    bookedBy: "admin",
    informCustomer: informsCustomer(body),
    ...(reservedUntil ? { reservedUntil } : {}),
  };
  if (!ctx.isMontageAdmin) {
    if (!reservedUntil || !(await mayReserveFor(ctx, body.submitId))) {
      return { error: forbidden() };
    }
    return {
      ...plan,
      teamIds: [ctx.montageTeamId as string],
      acceptedByTeamId: ctx.montageTeamId,
    };
  }
  try {
    return {
      ...plan,
      // Optional explicit Montagefirma(s); otherwise teams are matched to the
      // Submit's components automatically (optionally with a preferred team).
      teamIds: parseTeamIds(body.teamIds),
      preferredTeamId: parseTeamId(body.preferredTeamId),
      workFactors: parseWorkFactors(body.workFactors),
      fixedDays:
        body.fixedDays === undefined
          ? undefined
          : parseFixedDays(body.fixedDays),
      serviceKeys: parseServiceKeys(body.serviceKeys),
      equipmentIds: parseEquipmentIds(body.equipmentIds),
    };
  } catch (error) {
    return { error: bookingFailed(error) };
  }
}

/** A member of a Montageteam who takes part in the Anfrage. */
export async function mayReserveFor(
  ctx: AccessContext,
  submitId: string
): Promise<boolean> {
  if (!ctx.montageTeamId) return false;
  const submit = await Submit.findById(submitId)
    .select({ visibility: 1, emailAddress: 1, members: 1 })
    .lean<SubmitAccessShape>();
  const getEmails = () => getClerkEmailAddresses(ctx.userId);
  return (
    !!submit &&
    (await canReadSubmit(ctx, submit, getEmails)) &&
    !(await isSubmitOwner(submit, getEmails))
  );
}

/**
 * May cancel this appointment: the office, and a Monteur what they have
 * reserved themselves.
 */
export const mayCancel = async (
  ctx: AccessContext,
  bookingId: string
): Promise<boolean> =>
  ctx.isMontageAdmin ||
  !!(await Booking.exists({
    _id: bookingId,
    status: "reserved",
    teamIds: ctx.montageTeamId,
    createdBy: ctx.userId,
  }));

/** The id of a booking from the address, or 404. */
export const checkBookingId = (id: string): Response | null =>
  isDocumentId(id) ? null : notFound();
