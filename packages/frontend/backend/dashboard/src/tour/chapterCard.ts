/** The card „Kapitel starten“ in an answer of the assistant. Pure. */
import type { AssistantCard } from "../assistant/events";
import { findChapter, type TourChapter } from "./chapters";

const KIND = "tourChapter";

/** The tool of the assistant that offers a chapter, see chapterAsked. */
export const TOUR_TOOL = "rundgang_zeigen";

export const chapterCard = ({ key }: TourChapter): AssistantCard => ({
  kind: KIND,
  data: { chapter: key },
});

export const isChapterCard = ({ kind }: AssistantCard): boolean =>
  kind === KIND;

/** Undefined: there is no such chapter any more. */
export const chapterOf = (card: AssistantCard): TourChapter | undefined =>
  isChapterCard(card)
    ? findChapter((card.data as { chapter?: unknown } | null)?.chapter)
    : undefined;

/** The card a call of the tool has shown; null for its list of chapters. */
export const chapterAsked = (name: string, input: unknown) => {
  const chapter =
    name === TOUR_TOOL
      ? findChapter((input as { kapitel?: unknown } | null)?.kapitel)
      : undefined;
  return chapter ? chapterCard(chapter) : null;
};
