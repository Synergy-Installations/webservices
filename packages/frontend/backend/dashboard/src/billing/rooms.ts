/**
 * What a company can use up, and how that is shown. Pure, also for the
 * browser. The limits themselves: limits.ts.
 */

/** With the name people know it by. */
export const ROOMS = {
  /** Who belongs to the company; guests in projects do not count. */
  users: "Personen",
  /** Projects that are not closed. */
  projects: "Laufende Projekte",
  /** Bytes; in a plan GB. */
  storage: "Speicher",
  questionnaires: "Fragebögen",
  /** Dollars this month. */
  assistant: "Assistent",
} as const;
export type Room = keyof typeof ROOMS;
export const ROOM_KEYS = Object.keys(ROOMS) as Room[];

export const GIGABYTE = 1024 ** 3;

const comma = (value: number, digits: number): string =>
  value.toLocaleString("de-AT", {
    maximumFractionDigits: digits,
    useGrouping: false,
  });

/** „3“, „1,2 GB“, „4,50 Dollar“ */
export function roomText(room: Room, amount: number): string {
  if (room === "storage") {
    const gigabytes = amount / GIGABYTE;
    return gigabytes > 0 && gigabytes < 0.1
      ? "unter 0,1 GB"
      : `${comma(gigabytes, 1)} GB`;
  }
  if (room === "assistant") {
    return `${amount.toFixed(2).replace(".", ",")} Dollar`;
  }
  return comma(amount, 0);
}

export interface RoomUsage {
  room: Room;
  used: number;
  /** Null: no limit. */
  most: number | null;
}

/** Whole per cent, more than 100 if there is too much; null without limit. */
export function usedPercent({ used, most }: Omit<RoomUsage, "room">) {
  if (most === null) return null;
  if (most <= 0) return used > 0 ? 100 : 0;
  // Not „100 %“ as long as there is room.
  const percent = (used / most) * 100;
  return percent < 100 ? Math.floor(percent) : Math.round(percent);
}

export type RoomLevel = "ok" | "soon" | "full";

export function roomLevel(
  usage: Omit<RoomUsage, "room">,
  warnPercent: number
): RoomLevel {
  const percent = usedPercent(usage);
  if (percent === null) return "ok";
  if (usage.used >= (usage.most ?? Infinity)) return "full";
  return percent >= warnPercent ? "soon" : "ok";
}

/**
 * What would not fit into these limits. Nothing is deleted then, but nothing
 * new can be added.
 */
export const tooMuchFor = (
  usage: readonly RoomUsage[],
  limits: Readonly<Record<Room, number | null>>
): RoomUsage[] =>
  usage.flatMap(({ room, used }) => {
    const most = limits[room];
    return most !== null && used > most ? [{ room, used, most }] : [];
  });
