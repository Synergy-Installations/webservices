/**
 * When no single team can do everything: which services go together, and who
 * can do them. A suggestion for the office, nothing is planned by it. Pure.
 */
export interface SplitService {
  key: string;
  name: string;
  /** What a team has to be able to do for it. */
  capabilities: readonly string[];
}

export interface SplitTeam {
  _id: unknown;
  name?: string;
  capabilities?: readonly string[] | null;
}

export interface AppointmentPart {
  services: { key: string; name: string }[];
  /** Teams that can do all of it alone; [] = it needs several together. */
  teams: { id: string; name: string }[];
}

const can = (team: SplitTeam, needed: readonly string[]): boolean =>
  needed.every((key) => (team.capabilities ?? []).includes(key));

/**
 * As few appointments as possible, in the order of the services. Null: one
 * team can do everything, there is nothing to split, or it would not help:
 * nobody can do any of the parts alone either.
 */
export function splitAppointments(
  services: readonly SplitService[],
  teams: readonly SplitTeam[]
): AppointmentPart[] | null {
  const capable = teams.filter(({ capabilities }) => capabilities?.length);
  const everything = services.flatMap(({ capabilities }) => capabilities);
  if (
    services.length < 2 ||
    !everything.length ||
    capable.some((team) => can(team, everything))
  ) {
    return null;
  }
  const parts: { services: SplitService[]; teams: SplitTeam[] }[] = [];
  for (const service of services) {
    const own = capable.filter((team) => can(team, service.capabilities));
    const part = parts.find(({ teams: there }) =>
      there.some((team) => own.includes(team))
    );
    if (part) {
      part.services.push(service);
      part.teams = part.teams.filter((team) => own.includes(team));
    } else parts.push({ services: [service], teams: own });
  }
  return parts.length < 2 || !parts.some(({ teams: able }) => able.length)
    ? null
    : parts.map((part) => ({
        services: part.services.map(({ key, name }) => ({ key, name })),
        teams: part.teams.map(({ _id, name }) => ({
          id: String(_id),
          name: name ?? "",
        })),
      }));
}
