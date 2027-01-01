/** What the lists of the „Rundgang“ say about how far somebody is. Pure. */
import {
  findChapter,
  type TourChapter,
} from "@com.synergy/frontend-backend-dashboard/tour/chapters";
import type { TourState } from "@com.synergy/frontend-backend-dashboard/tour/state";
import type { Tour } from "@com.synergy/frontend-backend-dashboard/tour/tour";

/** Left in the middle: then one goes on instead of beginning anew. */
export const isOpen = ({ status, done, chapter, wasFinished }: TourState) =>
  status === "running" ||
  status === "paused" ||
  (!wasFinished && status !== "finished" && (!!chapter || done.length > 0));

/** The button that leads on. */
export const goOn = (
  state: TourState
): { do: "start" | "resume"; label: string } =>
  isOpen(state)
    ? { do: "resume", label: "Weitermachen" }
    : {
        do: "start",
        label: state.wasFinished ? "Von vorn beginnen" : "Rundgang starten",
      };

export const chaptersOf = ({ chapters }: Pick<Tour, "chapters">) =>
  chapters.flatMap(({ key }): TourChapter[] => {
    const chapter = findChapter(key);
    return chapter ? [chapter] : [];
  });

export const progressText = ({ chapters, state }: Tour): string => {
  const done = chapters.filter(({ key }) => state.done.includes(key)).length;
  return `${done} von ${chapters.length} Kapiteln gesehen`;
};
