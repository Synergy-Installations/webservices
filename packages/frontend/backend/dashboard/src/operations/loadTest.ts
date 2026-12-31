/**
 * What scripts/load-test.ts needs to know, without a database: where it may
 * run, invented projects and what the measured times mean.
 */
import { DEVELOPMENT_DATABASE } from "../db/utils/databaseName";

/** The invented company everything belongs to; `--clean` removes it. */
export const LOAD_COMPANY = {
  _id: "10ad7e5710ad7e5710ad7e57",
  name: "Lasttest (erfunden)",
} as const;

const LOCAL = ["localhost", "127.0.0.1", "[::1]"];

/** Why it must not run there, else null. */
export function loadTestRefusal({
  database,
  website,
}: {
  database: string | undefined;
  website: string;
}): string | null {
  if (database !== DEVELOPMENT_DATABASE) {
    return `Only with the database "${DEVELOPMENT_DATABASE}", not "${database ?? "the live one"}".`;
  }
  let host: string;
  try {
    host = new URL(website).hostname;
  } catch {
    return "Not an address.";
  }
  return LOCAL.includes(host) ? null : `Only against localhost, not ${host}.`;
}

const LAST_NAMES = [
  "Muster",
  "Beispiel",
  "Probe",
  "Test",
  "Vorlage",
  "Niemand",
];
const FIRST_NAMES = ["Anna", "Bert", "Clara", "David", "Eva", "Franz", "Greta"];
const PLACES = ["Musterdorf", "Beispielstadt", "Probebach"];
const SERVICES = ["Photovoltaik", "Speicher", "Wallbox", "Wärmepumpe"];
const STEPS = [
  "Anfrage prüfen",
  "Besichtigung",
  "Angebot",
  "Montage",
  "Abnahme",
];

const at = <T>(list: readonly T[], n: number): T => list[n % list.length];

/** The nth invented project, always the same. Nobody lives there. */
export function inventedProject(n: number, now: Date) {
  const lastName = `${at(LAST_NAMES, n)}${Math.floor(n / LAST_NAMES.length)}`;
  const firstName = at(FIRST_NAMES, n);
  const day = 24 * 60 * 60 * 1000;
  return {
    manual: {
      firstName,
      lastName,
      phone: `+43 1 000 ${String(n).padStart(5, "0")}`,
      address: `Erfundene Gasse ${n + 1}, 0000 ${at(PLACES, n)}`,
      services: [at(SERVICES, n), at(SERVICES, n + 1)],
      note: "Erfunden für den Lasttest. ".repeat(1 + (n % 20)),
      source: "phone",
    },
    title: `${firstName} ${lastName}, ${at(PLACES, n)}`,
    emailAddress: `kunde${n}@example.com`,
    // Spread over two years, the newest first.
    createdAt: new Date(now.getTime() - (n % 730) * day - n),
    steps: STEPS.map((title, order) => ({ title, order })),
    messages: n % 5,
  };
}

export interface RouteTimes {
  route: string;
  times: number[];
  failed: number;
}
export interface RouteResult {
  route: string;
  requests: number;
  failed: number;
  /** Half of the answers came within this time. */
  middleMs: number;
  /** 95 of 100 did. */
  slowMs: number;
}

const share = (sorted: readonly number[], part: number): number =>
  Math.round(
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))] ?? 0
  );

/** The slowest first. */
export const resultsOf = (routes: readonly RouteTimes[]): RouteResult[] =>
  routes
    .map(({ route, times, failed }) => {
      const sorted = [...times].sort((a, b) => a - b);
      return {
        route,
        requests: times.length,
        failed,
        middleMs: share(sorted, 0.5),
        slowMs: share(sorted, 0.95),
      };
    })
    .sort((a, b) => b.slowMs - a.slowMs);
