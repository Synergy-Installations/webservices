import { NextRequest } from "next/server";
import Team from "@com.synergy/frontend-backend-dashboard/team";
import Booking from "@com.synergy/frontend-backend-dashboard/booking";
import Equipment from "@com.synergy/frontend-backend-dashboard/models/equipment";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import TeamDayOccupancy from "@com.synergy/frontend-backend-dashboard/teamDayOccupancy";
import {
  AccessContext,
  canReadSubmit,
  SubmitAccessShape,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  bookingForViewer,
  calendarTeam,
} from "@com.synergy/frontend-backend-dashboard/calendar/calendarScope";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { isDayKey } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { activeBookings } from "@com.synergy/frontend-backend-dashboard/scheduling/bookingState";
import { sizesOfProjects } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import { getClerkEmailAddresses } from "../../_auth";
import { badRequest, failed } from "../../_submitWrite";
import { requireMontageViewer, json } from "../_auth";
import { companyRoute } from "../../_company";

/**
 * Confirmed and reserved bookings + blocks overlapping [from, to], plus the
 * team list. Admins see every team; a Monteur only ever gets their own team
 * (the `teamId` query param is ignored for them). `canOpenSubmit`: may open
 * the Anfrage behind the booking.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireMontageViewer(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  if (!isDayKey(from) || !isDayKey(to)) {
    return badRequest("from and to required");
  }
  try {
    const teamId = calendarTeam(ctx, searchParams.get("teamId"));
    const [teams, bookings, blocks] = await Promise.all([
      Team.find(ctx.isMontageAdmin ? {} : { _id: teamId })
        .sort({ name: 1 })
        .lean(),
      Booking.find({
        ...activeBookings(),
        startDate: { $lte: to },
        endDate: { $gte: from },
        ...(teamId ? { teamIds: teamId } : {}),
      }).lean<any[]>(),
      TeamDayOccupancy.find({
        type: "block",
        dateKey: { $gte: from, $lte: to },
        ...(teamId ? { teamId } : {}),
      }).lean(),
    ]);
    const projects = bookings.map((booking) => booking.inquiryId);
    const [openable, sizeOf, equipment, asksTeams] = await Promise.all([
      openableSubmits(ctx, projects),
      sizesOfProjects(projects),
      equipmentOf(bookings),
      isFeatureOn("teamConfirmation"),
    ]);
    return json({
      success: true,
      data: {
        teams,
        bookings: bookings.map((booking) => ({
          ...bookingForViewer(ctx, booking),
          ...withSize(sizeOf(booking.inquiryId)),
          // Switched off again: nobody is asked for an answer any more.
          ...(asksTeams ? {} : { teamResponses: [] }),
          canOpenSubmit: openable(booking.inquiryId),
        })),
        blocks,
        equipment,
      },
    });
  } catch (error) {
    return failed(error);
  }
}

const withSize = (size: string | null) => (size ? { size } : {});

async function openableSubmits(
  ctx: AccessContext,
  ids: unknown[]
): Promise<(id: unknown) => boolean> {
  if (ctx.isMontageAdmin) return () => true;
  const submits = await Submit.find({ _id: { $in: ids } })
    .select({ visibility: 1, emailAddress: 1, members: 1 })
    .lean<(SubmitAccessShape & { _id: unknown })[]>();
  let emails: Promise<string[]> | null = null;
  const getEmails = () => (emails ??= getClerkEmailAddresses(ctx.userId));
  const open = new Set<string>();
  for (const submit of submits) {
    if (await canReadSubmit(ctx, submit, getEmails)) {
      open.add(String(submit._id));
    }
  }
  return (id) => open.has(String(id));
}

/** Name and colour of what these bookings need. */
async function equipmentOf(bookings: { equipmentIds?: unknown[] }[]) {
  const ids = bookings.flatMap((booking) => booking.equipmentIds ?? []);
  if (!ids.length || !(await isFeatureOn("equipment"))) return [];
  return Equipment.find({ _id: { $in: ids } })
    .select({ name: 1, color: 1 })
    .lean();
}

export const GET = companyRoute(handleGet);
