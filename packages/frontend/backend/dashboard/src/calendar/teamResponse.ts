/**
 * „Bitte bestätigen“: a Montageteam says yes or no to an appointment. A no
 * changes nothing in the calendar — the office decides what happens next, and
 * gets a list of teams that could come instead. Server only.
 */
import mongoose from "mongoose";
import Booking from "../db/models/booking";
import Submit from "../db/models/submit";
import Team from "../db/models/team";
import TeamDayOccupancy from "../db/models/teamDayOccupancy";
import { activeBookings, stillTaken } from "../scheduling/bookingState";
import { extractRequirements } from "../scheduling/capabilities";
import { withTransaction } from "../scheduling/transaction";

const { ObjectId } = mongoose.Types;

export const MAX_REASON = 500;

export interface TeamResponseInput {
  teamId: string;
  accepted: boolean;
  /** Needed for a no. */
  reason: string;
  byUserId: string;
}

/** Stores the answer. Throws BOOKING_NOT_FOUND or TEAM_NOT_FOUND. */
export async function answerForTeam(
  bookingId: string,
  { teamId, accepted, reason, byUserId }: TeamResponseInput,
  now: Date = new Date()
): Promise<void> {
  await withTransaction(async (session) => {
    const booking = await Booking.findOne({
      _id: new ObjectId(bookingId),
      ...activeBookings(now),
    }).session(session);
    if (!booking) throw new Error("BOOKING_NOT_FOUND");
    // Exchanged in the meantime: the answer would count for somebody else.
    if (!booking.teamIds.map(String).includes(teamId)) {
      throw new Error("TEAM_NOT_FOUND");
    }
    booking.teamResponses = [
      ...(booking.teamResponses ?? []).filter(
        (entry: any) => String(entry.teamId) !== teamId
      ),
      {
        teamId: new ObjectId(teamId),
        status: accepted ? "accepted" : "declined",
        ...(accepted ? {} : { reason }),
        respondedAt: now,
        respondedBy: byUserId,
      },
    ];
    booking.updatedAt = now;
    await booking.save({ session });
  });
}

export interface SubstituteTeam {
  _id: string;
  name: string;
  color: string;
  /** Parts of the job this team has not declared. */
  lacks: string[];
}

/** Teams that are free on these days, those that can do everything first. */
export function substituteTeams({
  teams,
  days,
  busy,
  capabilities,
  notTeamIds,
}: {
  teams: readonly {
    _id: unknown;
    name: string;
    color: string;
    capabilities?: string[];
  }[];
  days: readonly string[];
  /** "teamId|dateKey" */
  busy: ReadonlySet<string>;
  capabilities: readonly { key: string; label: string }[];
  notTeamIds: readonly string[];
}): SubstituteTeam[] {
  return teams
    .filter(
      (team) =>
        !notTeamIds.includes(String(team._id)) &&
        days.every((day) => !busy.has(`${team._id}|${day}`))
    )
    .map((team) => ({
      _id: String(team._id),
      name: team.name,
      color: team.color,
      lacks: capabilities
        .filter(({ key }) => !team.capabilities?.includes(key))
        .map(({ label }) => label),
    }))
    .sort(
      (a, b) =>
        a.lacks.length - b.lacks.length || a.name.localeCompare(b.name, "de")
    );
}

/** Who could take over the part of `teamId` on exactly its days. */
export async function findSubstitutes(
  bookingId: string,
  teamId: string,
  now: Date = new Date()
): Promise<SubstituteTeam[]> {
  const booking = await Booking.findOne({
    _id: new ObjectId(bookingId),
    ...activeBookings(now),
  }).lean<any>();
  if (!booking) return [];
  const own = await TeamDayOccupancy.find({
    bookingId: booking._id,
    teamId: new ObjectId(teamId),
  })
    .select({ dateKey: 1 })
    .lean<{ dateKey: string }[]>();
  const days = own.map((day) => day.dateKey);
  if (!days.length) return [];
  const [teams, taken, submit] = await Promise.all([
    Team.find({ active: true })
      .select({ name: 1, color: 1, capabilities: 1 })
      .lean<any[]>(),
    TeamDayOccupancy.find({ dateKey: { $in: days }, ...stillTaken(now) })
      .select({ teamId: 1, dateKey: 1 })
      .lean<any[]>(),
    Submit.findById(booking.inquiryId).select({ data: 1 }).lean<any>(),
  ]);
  const { labels } = extractRequirements(submit?.data);
  const part = (booking.assignments ?? []).find(
    (entry: any) => String(entry.teamId) === teamId
  );
  return substituteTeams({
    teams,
    days,
    busy: new Set(taken.map((day) => `${day.teamId}|${day.dateKey}`)),
    capabilities: ((part?.capabilities ?? []) as string[]).map((key) => ({
      key,
      label: labels[key] ?? key,
    })),
    notTeamIds: booking.teamIds.map(String),
  });
}
