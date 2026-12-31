import { z } from "zod";
import { readable } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import { readTool } from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  SEARCH_LIMITS,
  type SearchAnswer,
} from "@com.synergy/frontend-backend-dashboard/daily/search";
import { GET as searchRoute } from "../../search/route";
import { readRoute, type ToolContext } from "../_context";

export const searchEverywhere = readTool({
  name: "ueberall_suchen",
  description:
    "Sucht ein Wort in allem, was diese Person sehen darf: Anfragen, Kontakte, Nachrichten, Dateien, Schritte, Aufgaben, Angebote, Rechnungen. Für einen Kundennamen genügt anfragen_suchen.",
  input: z.object({
    suche: z.string().min(SEARCH_LIMITS.query).max(SEARCH_LIMITS.queryLength),
  }),
  status: "Sucht überall …",
  async run({ suche }, context: ToolContext) {
    const { hits, isSimilar } = await readRoute<SearchAnswer>(
      context,
      searchRoute,
      { path: "search", query: { q: suche } }
    );
    return {
      data: readable({
        treffer: hits,
        hinweis: isSimilar && hits.length ? "Genau so steht es nirgends." : "",
      }),
    };
  },
});
