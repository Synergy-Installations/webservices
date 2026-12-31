import { z } from "zod";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { parseHelpText } from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as companyRoute } from "../../operator/companies/[id]/route";
import { GET as companiesRoute } from "../../operator/companies/route";
import { GET as helpRoute } from "../../operator/help/route";
import { GET as newsRoute } from "../../operator/news/route";
import { GET as operationsRoute } from "../../operator/operations/route";
import { GET as plansRoute } from "../../operator/plans/route";
import { GET as revenueRoute } from "../../operator/revenue/route";
import { GET as subscriptionsRoute } from "../../operator/subscriptions/route";
import { readRoute, type ToolContext } from "../_context";
import { id } from "../_tools/_inputs";
import { needed, readingTool, weighty } from "./_area";

/**
 * For the administrators of the operator, in the area of the operator. What
 * changes a company, a plan or a price stays on the pages „Betreiber“.
 */
export const readOperator = readingTool({
  name: "betreiber_lesen",
  text: "Alles über die Firmen auf der Plattform, nie Inhalte aus ihren Projekten. Ändern geht nur auf der Seite /dashboard/betreiber.",
  status: "Liest beim Betreiber nach …",
  uses: ["firma"],
  readings: {
    firmen: {
      text: "alle Firmen mit Stand und Größe",
      route: companiesRoute,
      at: () => ({ path: "operator/companies" }),
    },
    eine_firma: {
      text: "eine Firma, mit `firma`",
      route: companyRoute,
      at: ({ firma }) => {
        const company = needed(firma, "Nenn die Kennung der Firma.");
        return {
          path: `operator/companies/${company}`,
          params: { id: company },
        };
      },
    },
    abos: {
      text: "welche Firma welches Paket hat, was offen ist",
      route: subscriptionsRoute,
      at: () => ({ path: "operator/subscriptions" }),
    },
    einnahmen: {
      text: "Einnahmen aus den Abos",
      route: revenueRoute,
      at: () => ({ path: "operator/revenue" }),
    },
    pakete: {
      text: "die Pakete mit Preisen und Grenzen",
      route: plansRoute,
      at: () => ({ path: "operator/plans" }),
    },
    betrieb: {
      text: "ob alles läuft: Dienste, Aufgaben im Hintergrund, Fehler",
      route: operationsRoute,
      at: () => ({ path: "operator/operations" }),
    },
    fragen: {
      text: "Fragen der Firmen an den Betreiber",
      route: helpRoute,
      at: () => ({ path: "operator/help" }),
    },
    neuigkeiten: {
      text: "Einträge von „Was ist neu“, auch Entwürfe",
      route: newsRoute,
      at: () => ({ path: "operator/news" }),
    },
  },
});

export const answerCompany = proposeTool({
  name: "firmenfrage_beantworten",
  description:
    "Karte: die Frage einer Firma an den Betreiber beantworten. Die Kennung steht in betreiber_lesen (fragen).",
  input: z.object({ frage: id("Kennung"), text: z.string().max(2000) }),
  status: "Bereitet die Antwort vor …",
  async run({ frage, text }, context: ToolContext) {
    await readRoute(context, helpRoute, { path: "operator/help" });
    const checked = parseHelpText({ text });
    if ("error" in checked) throw new ToolError(checked.error);
    return weighty({
      title: say("Frage einer Firma beantworten"),
      verb: say("Antworten"),
      lines: [
        {
          label: say("Antwort"),
          value: checked.text,
          edit: { field: "text", type: "longText" as const, maxLength: 2000 },
        },
      ],
      meaning: {
        what: say("Die Antwort steht danach in der Hilfe der Firma."),
        who: say("Wer gefragt hat, bekommt eine Mitteilung."),
        undo: say("Zurückholen lässt sie sich nicht."),
      },
      action: proposalAction(
        "operatorHelp",
        { requestId: frage },
        { text: checked.text }
      ),
    });
  },
});
