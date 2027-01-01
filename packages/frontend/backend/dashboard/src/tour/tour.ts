/** What the server answers about the „Rundgang“. Only types and small rules. */
import type { TourKind, TourProject, TourViewer } from "./chapters";
import type { ChapterOutline, TourState } from "./state";

export interface Tour {
  viewer: TourViewer;
  state: TourState;
  /** Null: there is none to show, or the sample is yet to be made. */
  project: TourProject | null;
  /** What this person gets to see, in order. */
  chapters: ChapterOutline[];
  /** Ask whether they want to go round. */
  isDue: boolean;
  /** Chapters that came after they were through. */
  news: string[];
  /** The company's own word; "" = ours. */
  welcome: string;
  /** Questions Claude still answers; then stored answers come. */
  questionsLeft: number;
}

/** How long it takes, roughly. */
export const TOUR_MINUTES: Record<TourKind, number> = {
  admin: 10,
  office: 8,
  crew: 4,
  guest: 4,
  customer: 2,
};

/** Who works here, and whether they are through. Null: not to be seen. */
export interface TourPeople {
  people: { _id: string; name: string; isDone: boolean }[] | null;
}
