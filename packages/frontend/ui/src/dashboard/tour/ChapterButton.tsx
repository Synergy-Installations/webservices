"use client";

import type { AssistantCard } from "@com.synergy/frontend-backend-dashboard/assistant/events";
import { chapterOf } from "@com.synergy/frontend-backend-dashboard/tour/chapterCard";
import { ActionButton } from "../offers/fields";
import { useT } from "../shared/language/useT";
import { useTour } from "./context";

/** In an answer of the assistant: „Zeig mir, wie Abläufe gehen“. */
export const ChapterButton = ({ card }: { card: AssistantCard }) => {
  const t = useT();
  const { tour, act, isBusy } = useTour();
  const chapter = chapterOf(card);
  // Switched off or hidden since then.
  if (!chapter || !tour?.chapters.some(({ key }) => key === chapter.key)) {
    return null;
  }
  return (
    <ActionButton
      variant="primary"
      isBusy={isBusy}
      onClick={() => void act({ do: "chapter", chapter: chapter.key })}
    >
      {t("Zeigen:")} {t(chapter.title)}
    </ActionButton>
  );
};

export default ChapterButton;
