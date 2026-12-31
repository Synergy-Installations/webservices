import mongoose from "mongoose";
import Team from "../db/models/team";
import TeamDayOccupancy from "../db/models/teamDayOccupancy";
import { getConfig, MontageConfig } from "./config";
import { leadTimeWeeks } from "./rules";
import { stillTaken } from "./bookingState";
import { plannedDays, WorkEffort } from "./duration";
import {
  addDays,
  collectFreeWorkingDays,
  isWorkingDay,
  nextWorkingDay,
  todayKey,
} from "./dates";
import {
  assignRequirements,
  findTeamCover,
  TeamAssignment,
} from "./capabilities";

export interface AvailableSlot {
  startDate: string;
  endDate: string;
  workingDays: string[];
  /** Teams that would do the job and what each of them does. */
  teamIds: string[];
  assignments: TeamAssignment[];
  uncovered: string[];
}

/**
 * How teams are chosen for a job:
 *  - `teamIds` set      → explicit admin choice (all must be free; 2 teams
 *                         halve the span — they share the same work).
 *  - `requirements` set → capability matching: the smallest set of active
 *                         teams with capabilities that together cover every
 *                         requirement; each team works the full single-team
 *                         span in parallel (no halving). `preferredTeamId`
 *                         forces that team into the set.
 *  - neither            → legacy: the first `teamCount` free active teams.
 */
export interface TeamMatch {
  teamIds?: string[];
  requirements?: string[];
  preferredTeamId?: string | null;
  teamCount?: number;
}

export interface AvailabilityInput extends TeamMatch {
  kWp: number;
  components?: string[];
  /** „Dauer nach Aufwand“, see duration.ts. */
  effort?: WorkEffort | null;
  /** The days of this Anfrage count as free: it is being moved. */
  movingSubmitId?: string | null;
}

export type MatchMode = "explicit" | "capability" | "legacy";

export const matchMode = (m: TeamMatch): MatchMode =>
  m.teamIds?.length
    ? "explicit"
    : m.requirements !== undefined
      ? "capability"
      : "legacy";

/** Number of teams the span is divided by (only same-work teams halve). */
export const spanTeamCount = (m: TeamMatch): number => {
  const mode = matchMode(m);
  if (mode === "explicit") return m.teamIds!.length;
  if (mode === "capability") return 1;
  return Math.max(1, m.teamCount ?? 1);
};

export interface CandidateTeam {
  _id: unknown;
  name?: string;
  color?: string;
  capabilities?: string[];
}

export interface TeamPlan {
  placements: TeamPlacement[];
  teamIds: string[];
  workingDays: string[];
  assignments: TeamAssignment[];
  uncovered: string[];
}

/**
 * Choose the teams for a job starting on `start` (see TeamMatch). Returns null
 * when no valid team combination is free. Shared by the availability scan and
 * the booking writes so both always agree on the teams.
 */
export function planForStart(
  start: string,
  span: number,
  teams: CandidateTeam[],
  busy: Set<string>,
  cfg: MontageConfig,
  match: TeamMatch
): TeamPlan | null {
  const placements = placementsForStart(start, span, teams, busy, cfg);
  const requirements = match.requirements ?? [];
  const mode = matchMode(match);
  let chosen: TeamPlacement[];
  let assignments: TeamAssignment[];
  let uncovered: string[];

  if (mode === "capability") {
    const byId = new Map(teams.map((t) => [String(t._id), t]));
    const placed = placements.map((p) => ({
      ...byId.get(p.teamId)!,
      _id: p.teamId,
      placement: p,
    }));
    const cover = findTeamCover({
      requirements,
      teams: placed,
      preferredTeamId: match.preferredTeamId,
      // Prefer the combination that finishes earliest.
      rank: (set) =>
        set
          .map((t) => t.placement.endDate)
          .sort()
          .reverse()[0] ?? "",
    });
    if (!cover) return null;
    chosen = cover.teams.map((t) => t.placement);
    ({ assignments, uncovered } = cover);
  } else {
    const teamCount = spanTeamCount(match);
    if (placements.length < teamCount) return null;
    chosen = placements.slice(0, teamCount);
    const chosenTeams = chosen.map(
      (p) => teams.find((t) => String(t._id) === p.teamId) ?? { _id: p.teamId }
    );
    ({ assignments, uncovered } = assignRequirements(
      requirements,
      chosenTeams,
      match.preferredTeamId
    ));
  }

  return {
    placements: chosen,
    teamIds: chosen.map((p) => p.teamId),
    workingDays: Array.from(
      new Set(chosen.flatMap((p) => p.workingDays))
    ).sort(),
    assignments,
    uncovered,
  };
}

/**
 * Validate an explicit team choice from a request: 1–2 distinct ObjectIds.
 * Returns undefined for "automatic" and throws "INVALID_TEAMS" otherwise.
 */
export function parseTeamIds(value: unknown): string[] | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const list = (Array.isArray(value) ? value : String(value).split(","))
    .map((v) => String(v).trim())
    .filter(Boolean);
  if (list.length === 0) return undefined;
  const unique = Array.from(new Set(list));
  if (
    unique.length !== list.length ||
    unique.length > 2 ||
    unique.some((id) => !mongoose.isValidObjectId(id))
  ) {
    throw new Error("INVALID_TEAMS");
  }
  return unique;
}

/** A single optional team id from a request (preferred team), else null. */
export function parseTeamId(value: unknown): string | null {
  return typeof value === "string" && mongoose.isValidObjectId(value)
    ? value
    : null;
}

/**
 * Teams a placement may use: the explicitly chosen ones (active or not — the
 * admin decided); in capability mode all active teams that declared at least
 * one capability; otherwise all active teams. Throws "TEAM_NOT_FOUND" when a
 * chosen team does not exist.
 */
export async function loadCandidateTeams(
  teamIds?: string[],
  session?: mongoose.ClientSession,
  mode: MatchMode = teamIds?.length ? "explicit" : "legacy"
): Promise<CandidateTeam[]> {
  const filter =
    mode === "explicit" && teamIds?.length
      ? { _id: { $in: teamIds } }
      : mode === "capability"
        ? { active: true, "capabilities.0": { $exists: true } }
        : { active: true };
  const query = Team.find(filter).select({
    _id: 1,
    name: 1,
    color: 1,
    capabilities: 1,
  });
  if (session) query.session(session);
  const teams = await query.lean<CandidateTeam[]>();
  if (
    mode === "explicit" &&
    teamIds?.length &&
    teams.length !== teamIds.length
  ) {
    throw new Error("TEAM_NOT_FOUND");
  }
  // Stable order (by id) so scan and write prefer the same combination.
  return teams.sort((a, b) => String(a._id).localeCompare(String(b._id)));
}

/** Earliest bookable start = today + lead time, rolled to the next working day. */
export function earliestStart(
  components: string[],
  cfg: MontageConfig
): string {
  return addDays(todayKey(), leadTimeWeeks(components, cfg) * 7);
}

export interface TeamPlacement {
  teamId: string;
  workingDays: string[];
  endDate: string;
}

/**
 * The gap-aware placement each active team could take for a job starting on
 * `start`: the `span` free working days on/after `start` for that team, skipping
 * days it is already busy (so a job fills the gaps around existing bookings). A
 * team qualifies only if it is free on the start day itself — so every offered
 * start is a real Montagebeginn — and can gather all `span` days. Results are
 * ordered tightest-packing-first (earliest end, then teamId) so the availability
 * scan and the booking write agree on which teams to prefer.
 *
 * `busy` is a Set of "teamId|dateKey"; both this scan and `createHold` build it
 * the same way, and the unique `{teamId,dateKey}` index is the final guard at
 * write time regardless of what this advisory scan reported.
 */
export function placementsForStart(
  start: string,
  span: number,
  teams: { _id: unknown }[],
  busy: Set<string>,
  cfg: MontageConfig
): TeamPlacement[] {
  const s0 = nextWorkingDay(start, cfg);
  const out: TeamPlacement[] = [];
  for (const t of teams) {
    const id = String((t as { _id: unknown })._id);
    if (busy.has(`${id}|${s0}`)) continue; // busy on the start day itself
    const days = collectFreeWorkingDays(
      s0,
      span,
      cfg,
      (d) => !busy.has(`${id}|${d}`)
    );
    if (days.length === span) {
      out.push({
        teamId: id,
        workingDays: days,
        endDate: days[days.length - 1],
      });
    }
  }
  out.sort((a, b) =>
    a.endDate === b.endDate
      ? a.teamId.localeCompare(b.teamId)
      : a.endDate < b.endDate
        ? -1
        : 1
  );
  return out;
}

/**
 * Read-only scan of buildable start days over the configured horizon. For each
 * candidate working-day start, collect the working days the job needs and
 * return it when at least `teamCount` active teams are free for all of them.
 * Correctness is enforced at write time (the unique index); this is advisory.
 */
export async function findAvailableStartDates(
  input: AvailabilityInput
): Promise<AvailableSlot[]> {
  const { kWp, components = [], teamIds } = input;
  const mode = matchMode(input);
  const cfg = await getConfig();
  const span = plannedDays(kWp, spanTeamCount(input), cfg, input.effort);
  const teams = await loadCandidateTeams(teamIds, undefined, mode);
  if (teams.length === 0) return [];

  const out: AvailableSlot[] = [];
  const limit = addDays(todayKey(), cfg.horizonDays);
  const startFrom = nextWorkingDay(earliestStart(components, cfg), cfg);

  // Load all occupancy in the scan window in ONE query. Previously this ran a
  // `find` per candidate day (~85 sequential Atlas round-trips over the horizon),
  // which timed out on serverless (504). The upper bound is padded so a job that
  // starts near `limit` and extends past it still sees any trailing occupancy.
  const occ = await TeamDayOccupancy.find({
    dateKey: { $gte: startFrom, $lte: addDays(limit, span * 3 + 7) },
    ...stillTaken(),
    ...(input.movingSubmitId
      ? {
          inquiryId: { $ne: new mongoose.Types.ObjectId(input.movingSubmitId) },
        }
      : {}),
  })
    .select({ teamId: 1, dateKey: 1 })
    .lean();
  const busy = new Set(occ.map((o: any) => `${o.teamId}|${o.dateKey}`));

  let start = startFrom;
  while (start <= limit) {
    if (isWorkingDay(start, cfg)) {
      // Gap-aware: each team fills the next `span` free working days from `start`,
      // skipping days it is already busy. A start is offered when a valid team
      // combination can host it; the shown span uses the tightest-packing
      // teams so the customer sees the actual work days (day 1 & day 4, not 1–4).
      const plan = planForStart(start, span, teams, busy, cfg, input);
      if (plan) {
        out.push({
          startDate: start,
          endDate: plan.workingDays[plan.workingDays.length - 1],
          workingDays: plan.workingDays,
          teamIds: plan.teamIds,
          assignments: plan.assignments,
          uncovered: plan.uncovered,
        });
      }
    }
    start = addDays(start, 1);
  }
  return out;
}
