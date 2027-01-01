/** The card „Kapitel starten“ in an answer of the assistant. Pure. */
import type { AssistantCard } from "../assistant/events";
import { findChapter, type TourChapter } from "./chapters";

const KIND = "tourChapter";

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
