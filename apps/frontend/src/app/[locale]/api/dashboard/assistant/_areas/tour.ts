import { z } from "zod";
import {
  readTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  chapterCard,
  TOUR_TOOL,
} from "@com.synergy/frontend-backend-dashboard/tour/chapterCard";
import { findChapter } from "@com.synergy/frontend-backend-dashboard/tour/chapters";
import type { Tour } from "@com.synergy/frontend-backend-dashboard/tour/tour";
import { GET as tourRoute } from "../../tour/route";
import { readRoute, type ToolContext } from "../_context";

export const showTour = readTool({
  name: TOUR_TOOL,
  description:
    "Der Rundgang zeigt auf den echten Seiten, wie etwas geht, und die Person macht es dabei selbst. Ohne Angabe: welche Kapitel es für sie gibt. Mit kapitel: ein Knopf in deiner Antwort, mit dem dieses Kapitel startet. Nimm ihn, wenn jemand gezeigt bekommen will, wie etwas geht („Zeig mir, wie Abläufe gehen“).",
  input: z.object({
    kapitel: z
      .string()
      .max(40)
      .describe("Schlüssel aus der Liste der Kapitel")
      .optional(),
  }),
  status: "Sieht im Rundgang nach …",
  async run({ kapitel }, context: ToolContext) {
    const { chapters, state } = await readRoute<Tour>(context, tourRoute, {
      path: "tour",
    });
    const own = chapters.flatMap(({ key }) => findChapter(key) ?? []);
    if (!kapitel) {
      return {
        data: own.map(({ key, title, short }) => ({
          kapitel: key,
          titel: title,
          worum: short,
          gesehen: state.done.includes(key),
        })),
      };
    }
    const chapter = own.find(({ key }) => key === kapitel);
    if (!chapter) {
      throw new ToolError(
        "Dieses Kapitel gibt es für die Person nicht. Sieh ohne Angabe nach, welche es gibt."
      );
    }
    return {
      data: `Der Knopf zum Kapitel „${chapter.title}“ steht jetzt in deiner Antwort, über dem, was du noch schreibst.`,
      cards: [chapterCard(chapter)],
    };
  },
});
