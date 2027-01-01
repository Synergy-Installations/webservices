/** What the pages know about the running „Rundgang“. */
import { createContext, useContext } from "react";
import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import type {
  TourChapter,
  TourStep,
} from "@com.synergy/frontend-backend-dashboard/tour/chapters";
import type { TourAction } from "@com.synergy/frontend-backend-dashboard/tour/state";
import type { Tour } from "@com.synergy/frontend-backend-dashboard/tour/tour";
import type { AssistantTransport } from "../../assistant/session";

/** A step that happens in the window of the assistant. */
export interface Exercise {
  /** One per step: with another one the window starts anew. */
  key: string;
  step: TourStep;
  /** „Schritt 2 von 3“ */
  place: { chapter: string; index: number; count: number };
  /** Whose assistant it is, before the server has said so. */
  role: OrderRole;
  /** The conversation it happens in; null: the one outside of projects. */
  submitId: string | null;
  /** With stored answers: this instead of the server. */
  saved: AssistantTransport | null;
  /** Claude could answer, but the person has chosen not to. */
  mayAskClaude: boolean;
  /** Shown as added to the question; nothing is uploaded. */
  files: readonly { name: string }[];
  setSaved: (isSaved: boolean) => void;
}

export interface TourValue {
  /** Undefined: the function is off, or it is not loaded yet. */
  tour: Tour | undefined;
  /** In this tab right now. */
  isRunning: boolean;
  chapter: TourChapter | undefined;
  step: TourStep | undefined;
  exercise: Exercise | null;
  /** False if it did not work; `problem` says why. */
  act: (action: TourAction) => Promise<boolean>;
  /** The step is done, or they want to pass it over. */
  next: () => void;
  isBusy: boolean;
  problem: string | null;
  /** The window of the assistant shows the step: the panel is not needed. */
  setInWindow: (isInWindow: boolean) => void;
  /** Counts up when somebody wants the window of the assistant again. */
  windowWanted: number;
  openWindow: () => void;
  /** The chapter about the open page, for „Zeig mir diese Seite“. */
  chapterHere: TourChapter | undefined;
}

export const NO_TOUR: TourValue = {
  tour: undefined,
  isRunning: false,
  chapter: undefined,
  step: undefined,
  exercise: null,
  act: async () => false,
  next: () => {},
  isBusy: false,
  problem: null,
  setInWindow: () => {},
  windowWanted: 0,
  openWindow: () => {},
  chapterHere: undefined,
};

export const TourContext = createContext<TourValue>(NO_TOUR);
export const useTour = (): TourValue => useContext(TourContext);
