/**
 * How far somebody is in the „Rundgang“. It belongs to the person: of
 * others, administrators only see done or not. No times are kept. Pure.
 */
import { isDayKey, isObject } from "../platform/inputs";

export type TourStatus =
  /** Never answered. */
  | "new"
  /** „Später“: asked again on another day. */
  | "later"
  | "running"
  /** Put aside in the middle of a chapter. */
  | "paused"
  /** „Überspringen“: not asked any more. */
  | "skipped"
  | "finished";

export interface TourState {
  status: TourStatus;
  /** The day „Später“ was said, so that it is not asked again on it. */
  laterOn: string | null;
  /** Where they are; null between two chapters. */
  chapter: string | null;
  step: string | null;
  done: string[];
  /**
   * Chapters that were there when they finished or said no. One that comes
   * later, because a function was switched on, is offered by itself.
   */
  known: string[];
  /**
   * Only this one chapter: what the tour goes back to after it. Null: all of
   * them, one after the other.
   */
  after: "paused" | "skipped" | "finished" | null;
  /** Went round once, whatever they are doing now. */
  wasFinished: boolean;
}

export const NEW_TOUR: TourState = {
  status: "new",
  laterOn: null,
  chapter: null,
  step: null,
  done: [],
  known: [],
  after: null,
  wasFinished: false,
};

const STATUSES: readonly TourStatus[] = [
  "new",
  "later",
  "running",
  "paused",
  "skipped",
  "finished",
];

const AFTER = ["paused", "skipped", "finished"] as const;

const isKey = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z]{1,40}$/.test(value);
const keysIn = (value: unknown): string[] =>
  Array.from(new Set(Array.isArray(value) ? value.filter(isKey) : [])).slice(
    0,
    100
  );

/** Tolerant: what no longer fits is left out. Never throws. */
export function readTourState(stored: unknown): TourState {
  if (!isObject(stored)) return NEW_TOUR;
  const status = STATUSES.find((entry) => entry === stored.status) ?? "new";
  const chapter = isKey(stored.chapter) ? stored.chapter : null;
  return {
    status,
    laterOn: isDayKey(stored.laterOn) ? stored.laterOn : null,
    chapter,
    step: chapter && isKey(stored.step) ? stored.step : null,
    done: keysIn(stored.done),
    known: keysIn(stored.known),
    after: AFTER.find((entry) => entry === stored.after) ?? null,
    wasFinished: stored.wasFinished === true,
  };
}

/** What a chapter looks like from here: its key and its steps. */
export interface ChapterOutline {
  key: string;
  steps: readonly string[];
}

export type TourAction =
  /** From the beginning. */
  | { do: "start" }
  /** Goes on where it was. */
  | { do: "resume" }
  | { do: "later" }
  /** Not at all, or not the new chapters. */
  | { do: "skip" }
  | { do: "pause" }
  /** Only this chapter. */
  | { do: "chapter"; chapter: string }
  /** This step is done or was passed over: on to the next one. */
  | { do: "next"; chapter: string; step: string };

const ACTIONS = ["start", "resume", "later", "skip", "pause"] as const;

export function readTourAction(body: unknown): TourAction | null {
  if (!isObject(body)) return null;
  const { do: what, chapter, step } = body;
  const plain = ACTIONS.find((entry) => entry === what);
  if (plain) return { do: plain };
  if (what === "chapter" && isKey(chapter)) return { do: what, chapter };
  if (what === "next" && isKey(chapter) && isKey(step)) {
    return { do: what, chapter, step };
  }
  return null;
}

const at = (chapter: ChapterOutline | undefined) => ({
  chapter: chapter?.key ?? null,
  step: chapter?.steps[0] ?? null,
});

const merged = (...lists: readonly (readonly string[])[]): string[] =>
  Array.from(new Set(lists.flat()));

/** That was the last chapter, or the only one they wanted. */
const ended = (
  state: TourState,
  chapters: readonly ChapterOutline[]
): TourState => {
  const isAll = chapters.every(({ key }) => state.done.includes(key));
  const status = isAll ? "finished" : (state.after ?? "finished");
  return {
    ...state,
    status,
    chapter: null,
    step: null,
    after: null,
    wasFinished: state.wasFinished || status === "finished",
  };
};

/** `chapters`: those of this person now, in order. */
export function changeTour(
  state: TourState,
  action: TourAction,
  chapters: readonly ChapterOutline[],
  today: string
): TourState {
  const keys = chapters.map(({ key }) => key);
  switch (action.do) {
    case "start":
      // Nothing to show: then nothing begins.
      if (!chapters.length) return state;
      return {
        ...NEW_TOUR,
        status: "running",
        known: merged(state.known, keys),
        wasFinished: state.wasFinished,
        ...at(chapters[0]),
      };
    case "resume": {
      const current = chapters.find(({ key }) => key === state.chapter);
      const next =
        current ?? chapters.find(({ key }) => !state.done.includes(key));
      if (!next) return ended(state, chapters);
      return {
        ...state,
        status: "running",
        known: merged(state.known, keys),
        ...at(next),
        ...(current && state.step && current.steps.includes(state.step)
          ? { step: state.step }
          : {}),
      };
    }
    case "later":
      return { ...state, status: "later", laterOn: today };
    case "skip":
      return {
        ...state,
        // Who finished stays finished: they only want no more of it.
        status: state.status === "finished" ? "finished" : "skipped",
        chapter: null,
        step: null,
        after: null,
        known: merged(state.known, keys),
      };
    case "pause":
      return state.status === "running"
        ? { ...state, status: "paused" }
        : state;
    case "chapter": {
      const chapter = chapters.find(({ key }) => key === action.chapter);
      if (!chapter) return state;
      return {
        ...state,
        status: "running",
        // Who never answered knows now where it is, and is not asked.
        after:
          state.after ??
          AFTER.find((entry) => entry === state.status) ??
          "paused",
        known: merged(state.known.length ? state.known : keys, [chapter.key]),
        ...at(chapter),
      };
    }
    case "next": {
      const index = keys.indexOf(action.chapter);
      // Another device was faster, or the function was switched off.
      if (
        state.status !== "running" ||
        state.chapter !== action.chapter ||
        state.step !== action.step
      ) {
        return state;
      }
      if (index < 0) {
        return changeTour(
          { ...state, chapter: null },
          { do: "resume" },
          chapters,
          today
        );
      }
      const { steps } = chapters[index];
      const step = steps[steps.indexOf(action.step) + 1];
      if (step && steps.includes(action.step)) return { ...state, step };
      const done = merged(state.done, [action.chapter]);
      const next = state.after
        ? undefined
        : chapters.slice(index + 1).find(({ key }) => !done.includes(key));
      return next
        ? { ...state, done, ...at(next) }
        : ended({ ...state, done }, chapters);
    }
  }
}

/** Ask now whether somebody wants to go round? */
export const isDue = ({ status, laterOn }: TourState, today: string): boolean =>
  status === "new" || (status === "later" && laterOn !== today);

/** Chapters that came after the person was through. */
export const newChapters = (
  { status, done, known }: TourState,
  keys: readonly string[]
): string[] =>
  status === "finished" || status === "skipped"
    ? keys.filter((key) => !known.includes(key) && !done.includes(key))
    : [];

/** All that administrators get to see of somebody. */
export const hasFinished = (stored: unknown): boolean =>
  readTourState(stored).wasFinished;
