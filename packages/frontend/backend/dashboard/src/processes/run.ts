/** What a run of an „Ablauf“ remembers. Pure, for the server and the browser. */
import type { EventName } from "../platform/eventNames";

export const RUN_STATES = {
  /** Too many at once: it starts as soon as there is room. */
  queued: "Wartet auf einen freien Platz",
  running: "Läuft",
  waiting: "Wartet",
  /** Something went wrong; somebody has to look. */
  stuck: "Hängt",
  paused: "Angehalten",
  done: "Fertig",
  /** The project is gone or closed, or somebody said no. */
  ended: "Beendet",
  stopped: "Abgebrochen",
  /** Did not start; `note` says why. */
  held: "Nicht gestartet",
} as const;
export type RunState = keyof typeof RUN_STATES;

export const LIVE_STATES = [
  "queued",
  "running",
  "waiting",
  "stuck",
  "paused",
] as const satisfies readonly RunState[];
export const isLive = (state: RunState): boolean =>
  (LIVE_STATES as readonly RunState[]).includes(state);

export const WAITS = {
  event: "auf etwas, das passiert",
  requests: "auf Angefordertes",
  date: "auf einen Tag",
  duration: "einige Zeit",
  approval: "auf eine Zustimmung",
  cards: "auf Ihre Entscheidung",
  /** The background task takes it from here. */
  work: "auf die Ausführung",
  retry: "und versucht es noch einmal",
  /** The daily limit was reached. */
  room: "bis morgen, weil die Obergrenze für heute erreicht ist",
} as const;
export type WaitFor = keyof typeof WAITS;

export interface RunWait {
  for: WaitFor;
  /** These wake it up. */
  events: EventName[];
  since: Date;
  /** Then it goes on without. */
  lateAt: Date | null;
  /** What it was waiting for: the event, "yes" or "no". */
  hit: string | null;
  /** Who said yes or no. */
  byUserId: string | null;
}

/** What blocks leave behind for those after them. */
export interface RunFacts {
  /** What each assistant answered, by its block. */
  results: Record<string, string>;
  /** The last free text of an assistant. */
  text: string;
  /** What the last „Warten“ was over with. */
  event: EventName | null;
  /** What happened since then counts for the next „Warten“. */
  since: Date;
  /** What a webhook brought along. */
  inputs: Record<string, string>;
}

export const emptyFacts = (
  since: Date,
  inputs: Record<string, string> = {}
): RunFacts => ({ results: {}, text: "", event: null, since, inputs });

export const STEP_STATES = {
  running: "Läuft",
  done: "Erledigt",
  failed: "Nicht geklappt",
  skipped: "Übersprungen",
} as const;
export type StepState = keyof typeof STEP_STATES;

export const CARD_STATES = {
  open: "Offen",
  doing: "Läuft",
  done: "Ausgeführt",
  refused: "Abgelehnt",
  failed: "Nicht geklappt",
  /** Nobody decided in time. */
  lapsed: "Abgelaufen",
} as const;
export type CardState = keyof typeof CARD_STATES;

/** How to take something back that an „Ablauf“ has done. */
export type Undo =
  | { kind: "field"; fieldId: string; before: unknown; after: unknown }
  | { kind: "step"; from: string | null; to: string }
  | { kind: "task"; taskId: string }
  | { kind: "stepTask"; stepId: string; taskId: string }
  | { kind: "requests"; ids: string[] }
  | { kind: "files"; moves: { assetId: string; from: string; to: string }[] };

/** So much one block of the assistant may do and propose. */
export const MAX_DEEDS = 12;
