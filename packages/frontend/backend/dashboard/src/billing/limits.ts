/**
 * What a company may use, by its subscription. Server only.
 *
 * Nobody has a limit yet. The routes already ask before they add something,
 * so subscriptions only have to answer here.
 */
import type { FeatureKey } from "../platform/features";

/** What can be used up, with the name people know it by. */
export const ROOMS = {
  /** Who belongs to the company; guests in projects do not count. */
  users: "Personen",
  /** Projects that are not closed. */
  projects: "Laufende Projekte",
  /** Bytes. */
  storage: "Speicher",
  questionnaires: "Fragebögen",
  /** Dollars this month. */
  assistant: "Assistent",
} as const;
export type Room = keyof typeof ROOMS;

/** The highest number of each; null = no limit. */
export interface CompanyLimits extends Record<Room, number | null> {
  ownDomain: boolean;
  singleSignOn: boolean;
  /** Functions the subscription allows; null = all of them. */
  features: readonly FeatureKey[] | null;
}

const UNLIMITED: CompanyLimits = {
  users: null,
  projects: null,
  storage: null,
  questionnaires: null,
  assistant: null,
  ownDomain: true,
  singleSignOn: true,
  features: null,
};

/** The limits of the company of the frame. */
export async function companyLimits(): Promise<CompanyLimits> {
  return UNLIMITED;
}

export interface NoRoom {
  room: Room;
  /** Which limit it is and who can change it. */
  message: string;
}

/**
 * Is there room for `amount` more (bytes for "storage")? Null if so. Ask
 * before anything is saved, never in the middle. What a customer sends from
 * outside is never refused: the company would lose it.
 */
export async function requireRoom(
  room: Room,
  amount = 1
): Promise<NoRoom | null> {
  const most = (await companyLimits())[room];
  // What is used already is counted together with the first limits.
  if (most === null || amount <= most) return null;
  return {
    room,
    message: `Die Grenze für „${ROOMS[room]}“ ist erreicht. Ändern kann das ein Administrator unter „Einstellungen“ → „Abo“.`,
  };
}
