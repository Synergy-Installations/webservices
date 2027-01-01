import { z } from "zod";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import type { PaperOverview } from "@com.synergy/frontend-backend-dashboard/documents/papers";
import {
  PAPER_KIND_KEYS,
  type PaperKind,
  paperDefinition,
} from "@com.synergy/frontend-backend-dashboard/documents/paperKinds";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { NO_ORDER_RIGHT } from "../../_order";
import { GET as offerDraftRoute } from "../../submits/[id]/offers/draft/route";
import { openPapers } from "../../submits/[id]/papers/_papers";
import { GET as papersRoute } from "../../submits/[id]/papers/route";
import { allowed, submitOf, type ToolContext } from "../_context";
import { cardLines, projectLine } from "./_cards";
import { anfrage } from "./_inputs";
import { readPart } from "./order";

export const draftOffer = proposeTool({
  name: "angebotsentwurf",
  description:
    "Karte: Claude bereitet aus den Angaben der Anfrage einen Entwurf für ein Angebot vor, für alle ihre Leistungen. Preise und Summen rechnet die Anwendung. Das Büro prüft den Entwurf auf der Seite Angebot und gibt ihn dort frei.",
  input: z.object({
    anfrage,
    mit_nachrichten: z
      .boolean()
      .optional()
      .describe("true, wenn auch die Nachrichten gelesen werden sollen"),
  }),
  status: "Bereitet den Entwurf vor …",
  async run({ anfrage: named, mit_nachrichten }, context: ToolContext) {
    const submitId = submitOf(context, named);
    // The route is only open to who may write offers.
    const messages = await readPart<{ _id: string }[]>(
      context,
      offerDraftRoute,
      submitId,
      "offers/draft"
    );
    const draft = (messageIds: string[]) =>
      proposalAction("offerDraft", { submitId }, { messageIds });
    const withMessages = draft(messages.map(({ _id }) => _id));
    const isWith = !!mit_nachrichten && !!messages.length;
    return {
      title: say("Angebotsentwurf vorbereiten"),
      lines: cardLines(
        await projectLine(context, submitId),
        !!messages.length && {
          label: say("Claude liest"),
          value: isWith ? "with" : "without",
          edit: {
            field: "reads",
            type: "choice",
            options: [
              {
                value: "without",
                label: say("Nur die Angaben der Anfrage"),
                action: draft([]),
              },
              {
                value: "with",
                label: say(`Auch die letzten Nachrichten (${messages.length})`),
                action: withMessages,
              },
            ],
          },
        },
        {
          label: say("Danach"),
          value: say("Auf der Seite Angebot prüfen und freigeben."),
        }
      ),
      action: isWith ? withMessages : draft([]),
    };
  },
});

export const draftPaperCard = proposeTool({
  name: "unterlage_vorbereiten",
  description:
    "Karte: eine Unterlage für die Baustelle beginnen, mit dem, was das Projekt schon weiß. Gibt es schon einen Entwurf, füllt Claude dessen leere Texte aus. Nur für das Büro, das sie auf der Seite Unterlagen prüft und freigibt.",
  input: z.object({
    anfrage,
    art: z
      .enum(PAPER_KIND_KEYS as [PaperKind])
      .describe(
        PAPER_KIND_KEYS.map(
          (kind) => `${kind} = ${paperDefinition(kind).label}`
        ).join(", ")
      ),
  }),
  status: "Bereitet die Unterlage vor …",
  async run({ anfrage: named, art }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const gate = await allowed(openPapers(context.req, submitId));
    if (!gate.mayManage) throw new ToolError(NO_ORDER_RIGHT);
    const { papers } = await readPart<{ papers: PaperOverview[] }>(
      context,
      papersRoute,
      submitId,
      "papers"
    );
    const { label } = paperDefinition(art);
    const draft = papers.find(({ kind }) => kind === art)?.draft;
    if (draft && !(await isFeatureOn("workDocumentAiDraft"))) {
      throw new ToolError(
        "Der Entwurf liegt schon auf der Seite Unterlagen. Texte mit Claude vorbereiten ist ausgeschaltet."
      );
    }
    return {
      title: say(draft ? `${label}: Texte vorbereiten` : `${label} beginnen`),
      lines: cardLines(
        await projectLine(context, submitId),
        {
          label: say("Was geschieht"),
          value: say(
            draft
              ? "Claude füllt die leeren Texte im Entwurf aus. Was schon geschrieben ist, bleibt."
              : "Ein neuer Entwurf mit den Angaben des Projekts."
          ),
        },
        {
          label: say("Danach"),
          value: say("Auf der Seite Unterlagen prüfen und freigeben."),
        }
      ),
      action: draft
        ? proposalAction("paperDraft", { submitId, paperId: draft._id })
        : proposalAction("paperStart", { submitId }, { kind: art }),
    };
  },
});
