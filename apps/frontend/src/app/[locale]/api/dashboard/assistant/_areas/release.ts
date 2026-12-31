import { z } from "zod";
import {
  canManageContentAccess,
  canManageOffers,
  canRelease,
} from "@com.synergy/frontend-backend-dashboard/access";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  PAPER_KIND_KEYS,
  paperDefinition,
} from "@com.synergy/frontend-backend-dashboard/documents/paperKinds";
import type { PaperOverview } from "@com.synergy/frontend-backend-dashboard/documents/papers";
import { offerTotals } from "@com.synergy/frontend-backend-dashboard/offers/lines";
import {
  type Offer,
  offerStatus,
  releaseProblems,
} from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as chatRoute } from "../../submits/[id]/chats/[chatId]/route";
import { GET as closingRoute } from "../../submits/[id]/closing/route";
import { GET as handoverRoute } from "../../submits/[id]/handover/route";
import { GET as offersRoute } from "../../submits/[id]/offers/route";
import { GET as paperRoute } from "../../submits/[id]/papers/[paperId]/route";
import { GET as papersRoute } from "../../submits/[id]/papers/route";
import { GET as stepRoute } from "../../submits/[id]/steps/[stepId]/route";
import { GET as vaultRoute } from "../../submits/[id]/vaults/[vaultId]/route";
import { projectOf, submitOf, type ToolContext } from "../_context";
import { cardLines, projectLine } from "../_tools/_cards";
import { anfrage, id } from "../_tools/_inputs";
import { readPart } from "../_tools/order";
import { needed, weighty } from "./_area";
import { NO_PRICES, NO_RELEASE } from "./money";

const OFFER_ACTIONS = {
  freigeben: {
    title: say("Angebot freigeben"),
    verb: say("Freigeben"),
    what: say(
      "Das Angebot ist damit fertig und lässt sich in dieser Fassung nicht mehr ändern."
    ),
    who: say("Der Kunde bekommt noch nichts; verschickt wird eigens."),
    undo: say("Sie können es wieder zurückziehen."),
  },
  freigeben_und_senden: {
    title: say("Angebot freigeben und senden"),
    verb: say("Freigeben und senden"),
    what: say(
      "Das Angebot wird freigegeben und geht gleich als E-Mail hinaus."
    ),
    who: say("Der Kunde bekommt es und kann darauf antworten."),
    undo: say(
      "Die E-Mail lässt sich nicht zurückholen, das Angebot können Sie zurückziehen."
    ),
  },
  senden: {
    title: say("Angebot senden"),
    verb: say("Senden"),
    what: say("Das freigegebene Angebot geht jetzt als E-Mail hinaus."),
    who: say("Der Kunde bekommt es."),
    undo: say("Eine verschickte E-Mail lässt sich nicht zurückholen."),
  },
  als_gesendet_vermerken: {
    title: say("Angebot als gesendet vermerken"),
    verb: say("Vermerken"),
    what: say("Beim Angebot steht danach, dass der Kunde es hat."),
    who: say("Der Kunde bekommt dabei nichts, sieht es aber im Dashboard."),
    undo: say("Sie können es wieder zurückziehen."),
  },
  zurueckziehen: {
    title: say("Angebot zurückziehen"),
    verb: say("Zurückziehen"),
    what: say("Das Angebot gilt nicht mehr."),
    who: say("Der Kunde sieht es nicht mehr und kann es nicht mehr annehmen."),
    undo: say("Rückgängig geht das mit einer neuen Fassung."),
  },
} as const;

const INSIDE_ACTIONS = {
  auf_eis: ["hold", "Angebot auf Eis legen"],
  weiterfuehren: ["resume", "Angebot weiterführen"],
  neue_fassung: ["newVersion", "Neue Fassung des Angebots beginnen"],
} as const;

type OfferStep = keyof typeof OFFER_ACTIONS | keyof typeof INSIDE_ACTIONS;
const isInside = (step: OfferStep): step is keyof typeof INSIDE_ACTIONS =>
  step in INSIDE_ACTIONS;

export const handleOffer = proposeTool({
  name: "angebot_ausfuehren",
  description:
    "Karte: ein Angebot freigeben, senden, zurückziehen, auf Eis legen, weiterführen oder eine neue Fassung beginnen. Die Kennung kommt aus angebote_lesen. Annehmen oder ablehnen kann nur der Kunde selbst.",
  input: z.object({
    anfrage,
    angebot: id("Kennung des Angebots"),
    aktion: z.enum([
      ...Object.keys(OFFER_ACTIONS),
      ...Object.keys(INSIDE_ACTIONS),
    ] as [OfferStep, ...OfferStep[]]),
  }),
  status: "Bereitet das Angebot vor …",
  async run({ anfrage: named, angebot, aktion }, context: ToolContext) {
    const { ctx } = context;
    if (!canManageOffers(ctx)) throw new ToolError(NO_PRICES);
    const submitId = submitOf(context, named);
    const { offers } = await readPart<{ offers: Offer[] }>(
      context,
      offersRoute,
      submitId,
      "offers"
    );
    const offer = needed(
      offers.find(({ _id }) => _id === angebot),
      "Dieses Angebot gibt es bei dieser Anfrage nicht."
    );
    const ids = { submitId, offerId: offer._id };
    const lines = cardLines(
      await projectLine(context, submitId),
      {
        label: say("Angebot"),
        value: say(`${offer.number}, Fassung ${offer.release.version}`),
      },
      { label: say("Titel"), value: offer.content.title },
      {
        label: say("Summe"),
        value: formatCents(
          offerTotals(offer.content.lines, offer.content.tax).grossCents
        ),
      }
    );
    if (isInside(aktion)) {
      const [action, title] = INSIDE_ACTIONS[aktion];
      return {
        title,
        lines,
        action: proposalAction("offerInside", ids, { action }),
      };
    }
    if (!canRelease(ctx)) throw new ToolError(NO_RELEASE);
    const { title, verb, ...meaning } = OFFER_ACTIONS[aktion];
    const isRelease =
      aktion === "freigeben" || aktion === "freigeben_und_senden";
    if (isRelease) {
      if (offer.release.state !== "draft") {
        throw new ToolError("Dieses Angebot ist schon freigegeben.");
      }
      const missing = Object.values(releaseProblems(offer.content));
      if (missing.length) {
        throw new ToolError(
          `Vor der Freigabe fehlt noch: ${missing.join(" ")}`
        );
      }
    } else if (offerStatus(offer) === "draft") {
      throw new ToolError("Dieses Angebot ist noch nicht freigegeben.");
    }
    return weighty({
      title,
      verb,
      lines,
      meaning,
      action: isRelease
        ? proposalAction("offerRelease", ids, {
            action: "release",
            revision: offer.revision,
            send: aktion === "freigeben_und_senden",
          })
        : proposalAction("offerOut", ids, {
            action:
              aktion === "senden"
                ? "send"
                : aktion === "zurueckziehen"
                  ? "withdraw"
                  : "markSent",
          }),
    });
  },
});

export const releasePapers = proposeTool({
  name: "unterlagen_freigeben",
  description:
    "Karte: eine Unterlage für die Baustelle oder die Abschlussmappe für den Kunden freigeben, oder eine Freigabe zurücknehmen.",
  input: z.object({
    anfrage,
    was: z.enum(["abschlussmappe", ...PAPER_KIND_KEYS]),
    zuruecknehmen: z.boolean().optional(),
  }),
  status: "Bereitet die Freigabe vor …",
  async run({ anfrage: named, was, zuruecknehmen }, context: ToolContext) {
    if (!canRelease(context.ctx)) throw new ToolError(NO_RELEASE);
    const submitId = submitOf(context, named);
    const action = zuruecknehmen ? "withdraw" : "release";
    const project = await projectLine(context, submitId);
    if (was === "abschlussmappe") {
      const folder = await readPart(
        context,
        handoverRoute,
        submitId,
        "handover"
      );
      if (!folder.mayRelease) throw new ToolError(NO_RELEASE);
      if (folder.isShared === !zuruecknehmen) {
        throw new ToolError(
          folder.isShared
            ? "Die Abschlussmappe ist schon freigegeben."
            : "Die Abschlussmappe ist nicht freigegeben."
        );
      }
      const files = folder.groups.flatMap((group: any) =>
        group.files.map((file: any) => file.name)
      );
      return weighty({
        title: say(
          zuruecknehmen
            ? "Abschlussmappe zurücknehmen"
            : "Abschlussmappe freigeben"
        ),
        verb: say(zuruecknehmen ? "Zurücknehmen" : "Freigeben"),
        lines: cardLines(project, {
          label: say("In der Mappe"),
          value: files.join("\n") || say("Nichts"),
        }),
        meaning: zuruecknehmen
          ? {
              what: say(
                "Die Mappe ist nicht mehr zu sehen und lässt sich wieder ändern."
              ),
              who: say("Betroffen ist der Kunde."),
              undo: say("Sie können sie jederzeit wieder freigeben."),
            }
          : {
              what: say(
                "Die Mappe steht mit allen Dateien darin im Dashboard bereit."
              ),
              who: say(
                "Der Kunde kann sie ab sofort öffnen und herunterladen."
              ),
              undo: say("Sie können die Freigabe wieder zurücknehmen."),
            },
        action: proposalAction(
          "handoverRelease",
          { submitId },
          { action, revision: folder.revision }
        ),
      });
    }
    const kind = was as (typeof PAPER_KIND_KEYS)[number];
    const { label } = paperDefinition(kind);
    const { papers } = await readPart<{ papers: PaperOverview[] }>(
      context,
      papersRoute,
      submitId,
      "papers"
    );
    const entry = papers.find((paper) => paper.kind === kind);
    const found = needed(
      zuruecknehmen ? entry?.released : entry?.draft,
      zuruecknehmen
        ? `„${label}“ ist nicht freigegeben.`
        : `Von „${label}“ gibt es keinen Entwurf. Zuerst vorbereiten.`
    );
    const paper = await readPart(
      context,
      paperRoute,
      submitId,
      `papers/${found._id}`,
      { paperId: found._id }
    );
    const questions: unknown[] = paper.questions ?? [];
    return weighty({
      title: say(
        zuruecknehmen ? "Unterlage zurücknehmen" : "Unterlage freigeben"
      ),
      verb: say(zuruecknehmen ? "Zurücknehmen" : "Freigeben"),
      lines: cardLines(
        project,
        {
          label: say("Unterlage"),
          value: say(`${label}, Fassung ${found.version}`),
        },
        !!questions.length && {
          label: say("Noch offene Fragen"),
          value: questions
            .map((question: any) => question.text ?? String(question))
            .join("\n"),
        }
      ),
      meaning: zuruecknehmen
        ? {
            what: say("Die Unterlage gilt nicht mehr."),
            who: say("Das Montageteam sieht sie nicht mehr."),
            undo: say(
              "Rückgängig geht das nicht, nur mit einer neuen Fassung."
            ),
          }
        : {
            what: say("Die Unterlage gilt und ersetzt eine frühere Fassung."),
            who: say("Das Montageteam kann sie ab sofort öffnen."),
            undo: say("Sie können die Freigabe wieder zurücknehmen."),
          },
      action: proposalAction(
        "paperRelease",
        { submitId, paperId: found._id },
        { action, revision: paper.revision }
      ),
    });
  },
});

const PARTS = {
  schritt: { name: "Schritt", kind: "steps" },
  unterhaltung: { name: "Unterhaltung", kind: "chats" },
  ordner: { name: "Ordner", kind: "vaults" },
} as const;

/** The part a card is about, for who may decide who sees it. */
async function openPart(
  context: ToolContext,
  submitId: string,
  art: keyof typeof PARTS,
  partId: string
) {
  const { step, chat, vault } =
    art === "schritt"
      ? await readPart(context, stepRoute, submitId, `steps/${partId}`, {
          stepId: partId,
        })
      : art === "unterhaltung"
        ? await readPart(context, chatRoute, submitId, `chats/${partId}`, {
            chatId: partId,
          })
        : await readPart(context, vaultRoute, submitId, `vaults/${partId}`, {
            vaultId: partId,
          });
  return needed(step ?? chat ?? vault, "Das gibt es hier nicht.");
}

export const showPart = proposeTool({
  name: "sichtbar_machen",
  description:
    "Karte: einen Schritt, eine Unterhaltung oder einen Ordner für alle in der Anfrage sichtbar machen, auch für den Kunden, oder wieder nur für ausgewählte Personen. Wer einzeln dabei ist, regelt die Seite „Rechte“ dort.",
  input: z.object({
    anfrage,
    art: z.enum(Object.keys(PARTS) as [keyof typeof PARTS]),
    kennung: id("Kennung des Schritts, der Unterhaltung oder des Ordners"),
    fuer_alle: z.boolean(),
  }),
  status: "Bereitet die Freigabe vor …",
  async run({ anfrage: named, art, kennung, fuer_alle }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const { ctx } = await projectOf(context, submitId);
    const part = await openPart(context, submitId, art, kennung);
    const { name, kind } = PARTS[art];
    if (!canManageContentAccess(ctx, part, kind)) {
      throw new ToolError(
        "Das dürfen nur Personen mit „Rechte zuteilen“ für diesen Teil."
      );
    }
    if ((part.visibility === "public") === fuer_alle) {
      throw new ToolError(
        fuer_alle ? "Das sehen schon alle." : "Das sehen schon nur Ausgewählte."
      );
    }
    const body = { visibility: fuer_alle ? "public" : "private" };
    return weighty({
      title: say(fuer_alle ? `${name} freigeben` : `${name} verbergen`),
      verb: say(fuer_alle ? "Freigeben" : "Verbergen"),
      lines: cardLines(await projectLine(context, submitId), {
        label: name,
        value: String(part.title ?? part.name ?? ""),
      }),
      meaning: fuer_alle
        ? {
            what: say(
              "Alles darin ist ab sofort zu sehen, auch Nachrichten und Dateien."
            ),
            who: say(
              "Alle in dieser Anfrage sehen es, auch der Kunde und Subfirmen."
            ),
            undo: say(
              "Sie können es wieder verbergen; was jemand gelesen hat, weiß er."
            ),
          }
        : {
            what: say(
              "Danach sehen es nur mehr die ausgewählten Personen und das Büro."
            ),
            who: say(
              "Der Kunde und alle anderen in der Anfrage sehen es nicht mehr."
            ),
            undo: say("Sie können es jederzeit wieder freigeben."),
          },
      action:
        art === "schritt"
          ? proposalAction("stepShown", { submitId, stepId: kennung }, body)
          : art === "unterhaltung"
            ? proposalAction("chatShown", { submitId, chatId: kennung }, body)
            : proposalAction(
                "folderShown",
                { submitId, vaultId: kennung },
                body
              ),
    });
  },
});

export const closeProject = proposeTool({
  name: "projekt_abschliessen",
  description:
    "Karte: ein Projekt abschließen oder wieder öffnen. Fehlt noch etwas (abschluss_lesen), braucht es einen Grund.",
  input: z.object({
    anfrage,
    wieder_oeffnen: z.boolean().optional(),
    grund: z.string().max(500).optional(),
  }),
  status: "Bereitet den Abschluss vor …",
  async run({ anfrage: named, wieder_oeffnen, grund }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const closing = await readPart(context, closingRoute, submitId, "closing");
    if (!closing.mayManage) {
      throw new ToolError(
        "Abschließen dürfen nur Personen, die Aufträge führen."
      );
    }
    if (closing.isClosed === !wieder_oeffnen) {
      throw new ToolError(
        closing.isClosed
          ? "Das Projekt ist schon abgeschlossen."
          : "Das Projekt ist offen."
      );
    }
    const missing: string[] = closing.checks
      .filter((check: any) => !check.isDone)
      .map((check: any) => check.label);
    const reason = grund?.trim() ?? "";
    if (!wieder_oeffnen && missing.length && !reason) {
      throw new ToolError(
        `Es fehlt noch: ${missing.join(", ")}. Frag, warum trotzdem abgeschlossen wird.`
      );
    }
    return weighty({
      title: say(
        wieder_oeffnen ? "Projekt wieder öffnen" : "Projekt abschließen"
      ),
      verb: say(wieder_oeffnen ? "Öffnen" : "Abschließen"),
      lines: cardLines(
        await projectLine(context, submitId),
        !wieder_oeffnen &&
          !!missing.length && {
            label: say("Fehlt noch"),
            value: missing.join("\n"),
          },
        { label: say("Grund"), value: reason }
      ),
      meaning: wieder_oeffnen
        ? {
            what: say("Das Projekt gilt wieder als offen."),
            who: say("Das sehen alle im Büro."),
            undo: say("Sie können es wieder abschließen."),
          }
        : {
            what: say(
              "Das Projekt gilt als erledigt und verschwindet aus den offenen."
            ),
            who: say("Das sehen alle im Büro; der Kunde bekommt keine E-Mail."),
            undo: say("Sie können es wieder öffnen."),
          },
      action: proposalAction(
        "projectClosing",
        { submitId },
        {
          action: wieder_oeffnen ? "reopen" : "close",
          revision: closing.revision,
          reason,
        }
      ),
    });
  },
});
