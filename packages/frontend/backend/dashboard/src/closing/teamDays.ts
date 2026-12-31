/**
 * Working days and Montagen of each team in a time — server only. Reads the
 * calendar, with its own rules for working days.
 */
import TeamDayOccupancy from "../db/models/teamDayOccupancy";
import { dbConnect } from "../db/utils/mongodb";
import { loadCandidateTeams } from "../scheduling/availability";
import { getConfig } from "../scheduling/config";
import { addDays, isWorkingDay } from "../scheduling/dates";
import type { TeamDays } from "./evaluation";
import type { EvaluationRange } from "./evaluationRows";

export async function loadTeamDays({
  from,
  to,
}: EvaluationRange): Promise<TeamDays[]> {
  await dbConnect();
  const [teams, config, taken] = await Promise.all([
    loadCandidateTeams(),
    getConfig(),
    TeamDayOccupancy.find(
      {
        dateKey: { $gte: from, $lte: to },
        type: { $in: ["booking", "block"] },
      },
      "teamId dateKey type inquiryId"
    ).lean<
      { teamId: unknown; dateKey: string; type: string; inquiryId?: unknown }[]
    >(),
  ]);
  const workingDays: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (isWorkingDay(day, config)) workingDays.push(day);
  }
  const takenBy = new Map(
    taken.map((entry) => [`${entry.teamId}|${entry.dateKey}`, entry])
  );
  return teams.map((team) => {
    const teamId = String(team._id);
    const booked = new Map<string, number>();
    let available = 0;
    for (const day of workingDays) {
      const entry = takenBy.get(`${teamId}|${day}`);
      if (entry?.type === "block") continue;
      available += 1;
      if (entry?.inquiryId) {
        const submitId = String(entry.inquiryId);
        booked.set(submitId, (booked.get(submitId) ?? 0) + 1);
      }
    }
    return {
      teamId,
      name: team.name ?? "Team",
      available,
      booked: Array.from(booked, ([submitId, days]) => ({ submitId, days })),
    };
  });
}
