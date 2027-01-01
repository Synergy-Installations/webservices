import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import {
  canBookSubmit,
  canReadSubmit,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  rescheduleSubmit,
  scheduleSubmit,
} from "@com.synergy/frontend-backend-dashboard/montageBooking";
import { parseTeamId } from "@com.synergy/frontend-backend-dashboard/montageAvailability";
import { emitPlaced } from "@com.synergy/frontend-backend-dashboard/calendar/bookingEvents";
import { sendPlacedMails } from "@com.synergy/frontend-backend-dashboard/calendar/sendBookingMails";
import { sizesOfBookings } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { activeBookings } from "@com.synergy/frontend-backend-dashboard/scheduling/bookingState";
import { requireUser, getClerkEmailAddresses, json } from "../../../_auth";
import { requireFeature } from "../../../_features";
import {
  booked,
  bookingFailed,
  mayReserveFor,
} from "../../../montage/_bookings";
import { projectRoute } from "../../../_company";

/**
 * The confirmed or reserved Montagetermin of one Submit, readable by everyone who may read
 * the Submit (customer, members, admins). `canBook` tells the UI whether the
 * current user may book / re-book it themselves (see POST), `canReserve` whether
 * they may reserve it for their Montageteam.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  if (!isValidObjectId(params.id)) {
    return json({ success: false, error: "Not found" }, 404);
  }

  const submit = await Submit.findById(params.id)
    .select({ visibility: 1, emailAddress: 1, members: 1 })
    .lean<any>();
  if (!submit) return json({ success: false, error: "Not found" }, 404);

  const getEmails = () => getClerkEmailAddresses(ctx.userId);
  const allowed = await canReadSubmit(ctx, submit, getEmails);
  if (!allowed) return json({ success: false, error: "Forbidden" }, 403);

  const booking = await Booking.findOne({
    inquiryId: params.id,
    ...activeBookings(),
  })
    .select({
      startDate: 1,
      endDate: 1,
      workingDays: 1,
      durationDays: 1,
      teamCount: 1,
      teamIds: 1,
      status: 1,
      reservedUntil: 1,
      reservationExpiresAt: 1,
      customerName: 1,
      address: 1,
      kWp: 1,
      components: 1,
      assignments: 1,
      uncovered: 1,
      bookedBy: 1,
      serviceKeys: 1,
    })
    .lean<any>();

  // Team name + colour for "wer macht was" (customers have no team list).
  const teams = booking
    ? await Team.find({ _id: { $in: booking.teamIds ?? [] } })
        .select({ name: 1, color: 1 })
        .lean<any[]>()
    : [];

  const mayBook =
    (await isFeatureOn("customerSelfBooking")) &&
    (await canBookSubmit(ctx, submit, getEmails));
  const canBook =
    ctx.isMontageAdmin ||
    (mayBook && (!booking || booking.bookedBy === "customer"));

  const canReserve =
    !booking &&
    !ctx.isMontageAdmin &&
    !!ctx.montageTeamId &&
    (await isFeatureOn("bookingHold")) &&
    (await mayReserveFor(ctx, params.id));

  const shown = booking && {
    inquiryId: params.id,
    serviceKeys: booking.serviceKeys,
  };
  const size = shown ? (await sizesOfBookings([shown]))(shown) : null;

  return json({
    success: true,
    data: booking ? { ...booking, ...(size ? { size } : {}), teams } : null,
    canBook,
    canReserve,
  });
}

/**
 * Customer self-booking from the dashboard: book (or move their own) Montage-
 * termin for this Submit. kWp / components are re-derived from the Submit;
 * teams are matched by capability, `teamId` is an optional preferred team.
 * Bookings made or changed by an admin can only be changed by an admin.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  if (!isValidObjectId(params.id)) {
    return json({ success: false, error: "Not found" }, 404);
  }

  const submit = await Submit.findById(params.id)
    .select({ visibility: 1, emailAddress: 1, members: 1 })
    .lean<any>();
  if (!submit) return json({ success: false, error: "Not found" }, 404);

  const allowed = await canBookSubmit(ctx, submit, () =>
    getClerkEmailAddresses(ctx.userId)
  );
  if (!allowed) return json({ success: false, error: "Forbidden" }, 403);
  // Switched off, only the office plans.
  const off = ctx.isMontageAdmin
    ? null
    : await requireFeature("customerSelfBooking");
  if (off) return off;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ success: false, error: "invalid body" }, 400);
  }
  const startDate = typeof body?.startDate === "string" ? body.startDate : "";
  if (!startDate) {
    return json({ success: false, error: "startDate required" }, 400);
  }
  const preferredTeamId = parseTeamId(body?.teamId);

  const existing = await Booking.findOne({
    inquiryId: params.id,
    ...activeBookings(),
  })
    .select({ bookedBy: 1 })
    .lean<any>();
  if (existing && existing.bookedBy !== "customer" && !ctx.isMontageAdmin) {
    return json({ success: false, error: "BOOKED_BY_ADMIN" }, 409);
  }

  try {
    const input = {
      submitId: params.id,
      startDate,
      preferredTeamId,
      createdBy: ctx.userId,
      bookedBy: "customer" as const,
      // Customers must respect lead time / horizon / working days.
      enforceBookingWindow: true,
    };
    const result = existing
      ? await rescheduleSubmit(input)
      : await scheduleSubmit(input);
    await emitPlaced(result, { submitId: params.id, byUserId: ctx.dbUserId });
    return booked(
      result.bookingId,
      await sendPlacedMails(result, { byUserId: ctx.userId })
    );
  } catch (error) {
    return bookingFailed(error);
  }
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);
