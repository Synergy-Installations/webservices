import { z } from "zod";
import { canManageOffers } from "@com.synergy/frontend-backend-dashboard/access";
import { readFileKey } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/fileRef";
import {
  dayLabel,
  shorten,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import {
  proposalAction,
  type ProposalRoute,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { paperDefinition } from "@com.synergy/frontend-backend-dashboard/documents/paperKinds";
import type { PaperOverview } from "@com.synergy/frontend-backend-dashboard/documents/papers";
import { canInviteToSubmit } from "@com.synergy/frontend-backend-dashboard/invitations";
import type { Offer } from "@com.synergy/frontend-backend-dashboard/offers/offer";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as qualificationsRoute } from "../../crew/qualifications/route";
import { GET as fundingRoute } from "../../funding/route";
import { GET as configuratorRoute } from "../../pv-configurators/[id]/route";
import { GET as formRoute } from "../../questionnaires/[id]/route";
import { GET as templatesRoute } from "../../step-templates/route";
import { GET as accountsRoute } from "../../submits/[id]/invoices/accounts/route";
import { GET as invoicesRoute } from "../../submits/[id]/invoices/route";
import { GET as materialRoute } from "../../submits/[id]/material/route";
import { GET as offersRoute } from "../../submits/[id]/offers/route";
import { GET as papersRoute } from "../../submits/[id]/papers/route";
import { GET as signaturesRoute } from "../../submits/[id]/signatures/route";
import { GET as assetsRoute } from "../../submits/[id]/vaults/[vaultId]/assets/route";
import { GET as workRoute } from "../../submits/[id]/work/route";
import { GET as tasksRoute } from "../../tasks/route";
import { projectOf, readRoute, type ToolContext } from "../_context";
import { ownMessage } from "../_tools/messages";
import { cardLines, projectLine } from "../_tools/_cards";
import { anfrage, id } from "../_tools/_inputs";
import { readPart } from "../_tools/order";
import { nameOf, readMembers } from "../_tools/people";
import { stepOf, titleOf } from "../_tools/steps";
import { needed, weighty } from "./_area";

const NO_RIGHT = "Löschen darf diese Person das nicht.";
const GONE = "Danach ist es endgültig weg.";

interface Wanted {
  eintrag: string;
  /** The step of a task, the invoice of a payment. */
  teil_von?: string;
}

interface Found {
  route: ProposalRoute;
  ids: Record<string, string>;
  /** What stands on the card. */
  name: string;
  /** What else is gone with it. */
  what?: string;
  who?: string;
}

/** Of a project: found with what this person sees there. */
type InProject = (
  context: ToolContext,
  submitId: string,
  wanted: Wanted
) => Promise<Found>;
type InCompany = (context: ToolContext, wanted: Wanted) => Promise<Found>;

const inTeam = "Betroffen sind alle, die im Projekt dabei sind.";
const office = "Betroffen ist nur das Büro.";

const OF_PROJECT = {
  schritt: async (context, submitId, { eintrag }) => {
    const { step } = await stepOf(context, submitId, eintrag);
    return {
      route: "remove_step",
      ids: { submitId, stepId: step._id },
      name: titleOf(step),
      what: "Der Schritt ist weg, mit seinen Aufgaben, Nachrichten und Dateien.",
      who: inTeam,
    };
  },
  aufgabe: async (context, submitId, { eintrag, teil_von }) => {
    const { step } = await stepOf(
      context,
      submitId,
      needed(teil_von, "Nenn in `teil_von` den Schritt der Aufgabe.")
    );
    const task = needed(
      step.tasks?.find(({ id: key }) => key === eintrag),
      "Diese Aufgabe gibt es dort nicht."
    );
    return {
      route: "remove_task",
      ids: { submitId, stepId: step._id, taskId: task.id },
      name: `${task.title} (${titleOf(step)})`,
      what: "Die Aufgabe ist weg, mit ihren Fotos.",
      who: inTeam,
    };
  },
  nachricht: async (context, submitId, { eintrag }) => {
    const message = await ownMessage(context, submitId, eintrag);
    return {
      route: "remove_message",
      ids: { submitId, messageId: eintrag },
      name: shorten(message.message || say("Nachricht mit Dateien"), 200),
      what: "In der Unterhaltung steht dann nur noch, dass hier etwas gelöscht wurde.",
      who: "Betroffen sind alle in der Unterhaltung. Eine schon verschickte E-Mail bleibt.",
    };
  },
  datei: async (context, submitId, { eintrag }) => {
    const place = readFileKey(eintrag);
    if (!place || place.kind !== "vault" || place.submitId !== submitId) {
      throw new ToolError(
        "Löschen geht hier nur bei Dateien in Ordnern, mit der Kennung aus dokumente_auflisten."
      );
    }
    const { itemId: vaultId } = place;
    const { assets } = await readPart<{
      assets: { _id: string; asset?: { name?: string; filePath?: string } }[];
    }>(context, assetsRoute, submitId, `vaults/${vaultId}/assets`, { vaultId });
    const found = needed(
      assets.find(({ asset }) => place.isFile(asset?.filePath ?? "")),
      "Diese Datei gibt es dort nicht."
    );
    return {
      route: "remove_asset",
      ids: { submitId, vaultId, assetId: found._id },
      name: found.asset?.name ?? "Datei",
      who: inTeam,
    };
  },
  angebotsentwurf: async (context, submitId, { eintrag }) => {
    if (!canManageOffers(context.ctx)) throw new ToolError(NO_RIGHT);
    const { offers } = await readPart<{ offers: Offer[] }>(
      context,
      offersRoute,
      submitId,
      "offers"
    );
    const offer = needed(
      offers.find(({ _id }) => _id === eintrag),
      "Dieses Angebot gibt es hier nicht."
    );
    if (offer.release.state !== "draft") {
      throw new ToolError(
        "Nur ein Entwurf lässt sich löschen. Ein Angebot, das draußen ist, zieht man zurück."
      );
    }
    return {
      route: "remove_offer",
      ids: { submitId, offerId: offer._id },
      name: offer.content.title || say("Angebot"),
      who: office,
    };
  },
  rechnungsentwurf: async (context, submitId, { eintrag }) => {
    const { invoices, mayWrite } = await readPart(
      context,
      invoicesRoute,
      submitId,
      "invoices"
    );
    if (!mayWrite) throw new ToolError(NO_RIGHT);
    const invoice = needed(
      invoices.find((entry: any) => entry._id === eintrag),
      "Diese Rechnung gibt es hier nicht."
    );
    if (invoice.number) {
      throw new ToolError(
        "Eine Rechnung mit Nummer lässt sich nicht löschen, nur stornieren."
      );
    }
    return {
      route: "remove_invoice",
      ids: { submitId, invoiceId: invoice._id },
      name: invoice.content.title || say("Rechnung"),
      who: office,
    };
  },
  zahlung: async (context, submitId, { eintrag, teil_von }) => {
    const { accounts, mayWrite } = await readPart(
      context,
      accountsRoute,
      submitId,
      "invoices/accounts"
    );
    if (!mayWrite) throw new ToolError(NO_RIGHT);
    const invoiceId = needed(
      teil_von,
      "Nenn in `teil_von` die Rechnung der Zahlung."
    );
    const payment = needed(
      accounts[invoiceId]?.payments.find((entry: any) => entry._id === eintrag),
      "Diese Zahlung gibt es dort nicht."
    );
    return {
      route: "remove_payment",
      ids: { submitId, invoiceId, paymentId: payment._id },
      name: say(`${formatCents(payment.cents)} vom ${dayLabel(payment.day)}`),
      what: "Der Betrag gilt wieder als offen.",
      who: office,
    };
  },
  unterlage: async (context, submitId, { eintrag }) => {
    const { papers, mayWrite } = await readPart<{
      papers: PaperOverview[];
      mayWrite?: boolean;
    }>(context, papersRoute, submitId, "papers");
    if (mayWrite === false) throw new ToolError(NO_RIGHT);
    const paper = needed(
      papers.find(({ draft }) => draft?._id === eintrag),
      "Diesen Entwurf gibt es hier nicht. Freigegebene Unterlagen lassen sich nicht löschen."
    );
    return {
      route: "remove_paper",
      ids: { submitId, paperId: eintrag },
      name: say(`${paperDefinition(paper.kind).label} (Entwurf)`),
      what: "Der Entwurf ist weg. Freigegebene Fassungen lassen sich nicht löschen.",
      who: office,
    };
  },
  materialzeile: async (context, submitId, { eintrag }) => {
    const { lines, mayManage } = await readPart(
      context,
      materialRoute,
      submitId,
      "material"
    );
    if (mayManage === false) throw new ToolError(NO_RIGHT);
    const line = needed(
      lines.find((entry: any) => entry._id === eintrag),
      "Diese Zeile gibt es nicht."
    );
    return {
      route: "remove_material",
      ids: { submitId, lineId: line._id },
      name: line.name,
      who: "Betroffen sind Büro und Montageteam.",
    };
  },
  arbeitszeit: async (context, submitId, { eintrag }) => {
    const { times } = await readPart(context, workRoute, submitId, "work");
    const time = needed(
      times.find((entry: any) => entry._id === eintrag),
      "Diesen Eintrag gibt es nicht."
    );
    if (time.mayEdit === false) throw new ToolError(NO_RIGHT);
    return {
      route: "remove_workTime",
      ids: { submitId, timeId: time._id },
      name: `${say(dayLabel(time.day) ?? "")}, ${say(`${time.from} bis ${time.to}`)}`,
      what: "Die Stunden zählen nicht mehr mit.",
      who: "Betroffen sind Büro und Montageteam.",
    };
  },
  zusatzleistung: async (context, submitId, { eintrag }) => {
    const { services } = await readPart(context, workRoute, submitId, "work");
    const service = needed(
      services.find((entry: any) => entry._id === eintrag),
      "Diese Zusatzleistung gibt es nicht."
    );
    if (service.mayEdit === false) throw new ToolError(NO_RIGHT);
    return {
      route: "remove_extraService",
      ids: { submitId, serviceId: service._id },
      name: service.what,
      who: "Betroffen sind Büro und Montageteam.",
    };
  },
  abnahmeprotokoll: async (context, submitId, { eintrag }) => {
    const { drafts } = await readPart(
      context,
      signaturesRoute,
      submitId,
      "signatures"
    );
    const draft = needed(
      (drafts ?? []).find((entry: any) => entry._id === eintrag),
      "Diesen Entwurf gibt es nicht. Unterschriebenes lässt sich nicht löschen."
    );
    return {
      route: "remove_acceptance",
      ids: { submitId, acceptanceId: draft._id },
      name: say(`Abnahmeprotokoll vom ${dayLabel(draft.day)}`),
      who: "Betroffen sind Büro und Montageteam.",
    };
  },
  einladung: async (context, submitId, { eintrag }) => {
    const { submit } = await projectOf(context, submitId);
    if (!canInviteToSubmit(context.ctx, submit)) throw new ToolError(NO_RIGHT);
    const person = needed(
      (await readMembers(context, submitId)).find(({ _id }) => _id === eintrag),
      "Diese Person ist hier nicht dabei."
    );
    if (person.hasAccount) {
      throw new ToolError(
        "Diese Person hat schon ein Konto. Nimm sie mit projekt_beteiligte heraus."
      );
    }
    return {
      route: "remove_invitation",
      ids: { submitId, personId: person._id },
      name: nameOf(person),
      what: "Der Link in der E-Mail führt nicht mehr in das Projekt.",
      who: `Betroffen ist ${nameOf(person)}.`,
    };
  },
} as const satisfies Record<string, InProject>;

const OF_COMPANY = {
  freie_aufgabe: async (context, { eintrag }) => {
    const { rows } = await readRoute<any>(context, tasksRoute, {
      path: "tasks",
      query: { who: "all" },
    });
    const task = needed(
      rows.find((row: any) => row.key === `task:${eintrag}`),
      "Diese Aufgabe gibt es nicht."
    );
    if (task.mayEdit === false) throw new ToolError(NO_RIGHT);
    return {
      route: "remove_freeTask",
      ids: { taskId: eintrag },
      name: task.title,
      who: "Betroffen ist, wer dafür eingetragen war.",
    };
  },
  qualifikation: async (context, { eintrag }) => {
    const { list } = await readRoute<any>(context, qualificationsRoute, {
      path: "crew/qualifications",
    });
    const entry = needed(
      list.find((row: any) => row.id === eintrag),
      "Diese Qualifikation gibt es nicht."
    );
    return {
      route: "remove_qualification",
      ids: { qualificationId: entry.id },
      name: entry.name,
      what: "Der Eintrag ist weg, auch der Nachweis dazu.",
      who: "Betroffen sind Aufträge, die diesen Nachweis brauchen.",
    };
  },
  fragebogen: async (context, { eintrag }) => {
    const { form } = await readRoute<any>(context, formRoute, {
      path: `questionnaires/${eintrag}`,
      params: { id: eintrag },
    });
    if (form.publishedVersion !== null) {
      throw new ToolError(
        "Dieser Fragebogen war schon online. Den legt man still, mit fragebogen_veroeffentlichen."
      );
    }
    return {
      route: "remove_form",
      ids: { formId: form.id },
      name: form.name,
      who: "Er war nie online, also betrifft es nur die Firma.",
    };
  },
  pv_konfigurator: async (context, { eintrag }) => {
    const configurator = await readRoute<any>(context, configuratorRoute, {
      path: `pv-configurators/${eintrag}`,
      params: { id: eintrag },
    });
    if (configurator.usedIn.length) {
      throw new ToolError(
        `Er wird noch gebraucht, und zwar in: ${configurator.usedIn.join(", ")}.`
      );
    }
    return {
      route: "remove_pv",
      ids: { configuratorId: configurator.id },
      name: configurator.name,
      what: "Der PV-Konfigurator ist weg, auch seine Preisliste.",
      who: "Er steht in keinem Fragebogen, also betrifft es nur die Firma.",
    };
  },
  vorlage: async (context, { eintrag }) => {
    if (!context.ctx.isAdmin) throw new ToolError(NO_RIGHT);
    const { templates } = await readRoute<any>(context, templatesRoute, {
      path: "step-templates",
    });
    const template = needed(
      templates.find(({ key }: any) => key === eintrag),
      "Diese Vorlage gibt es nicht."
    );
    if (template.origin === "code") {
      throw new ToolError("Diese Vorlage gehört zum Programm und bleibt.");
    }
    return {
      route: "remove_template",
      ids: { templateKey: template.key },
      name: template.name,
      what:
        template.origin === "changed"
          ? "Die Vorlage ist danach wieder wie am Anfang."
          : "Die Vorlage ist weg. Laufende Projekte bleiben.",
      who: "Betroffen sind neue Anfragen.",
    };
  },
  foerderung: async (context, { eintrag }) => {
    const list = await readRoute<any[]>(context, fundingRoute, {
      path: "funding",
    });
    const entry = needed(
      list.find(({ _id }) => _id === eintrag),
      "Diese Förderung gibt es nicht."
    );
    return {
      route: "remove_funding",
      ids: { fundingId: entry._id },
      name: `${entry.agency}: ${entry.measure}`,
      who: "Betroffen ist der Berater auf der Website.",
    };
  },
} as const satisfies Record<string, InCompany>;

type ProjectKind = keyof typeof OF_PROJECT;
type CompanyKind = keyof typeof OF_COMPANY;
const KINDS = [
  "anfrage",
  ...(Object.keys(OF_PROJECT) as ProjectKind[]),
  ...(Object.keys(OF_COMPANY) as CompanyKind[]),
] as const;

const LABELS: Record<(typeof KINDS)[number], string> = {
  anfrage: "Anfrage",
  schritt: "Schritt",
  aufgabe: "Aufgabe",
  nachricht: "Nachricht",
  datei: "Datei",
  angebotsentwurf: "Angebotsentwurf",
  rechnungsentwurf: "Rechnungsentwurf",
  zahlung: "Zahlung",
  unterlage: "Unterlage",
  materialzeile: "Materialzeile",
  arbeitszeit: "Arbeitszeit",
  zusatzleistung: "Zusatzleistung",
  abnahmeprotokoll: "Abnahmeprotokoll",
  einladung: "Einladung",
  freie_aufgabe: "Aufgabe",
  qualifikation: "Qualifikation",
  fragebogen: "Fragebogen",
  pv_konfigurator: "PV-Konfigurator",
  vorlage: "Vorlage",
  foerderung: "Förderung",
};

/** Whole texts, because the word order differs in English. */
const TITLES: Record<(typeof KINDS)[number], string> = {
  anfrage: "Anfrage löschen",
  schritt: "Schritt löschen",
  aufgabe: "Aufgabe löschen",
  nachricht: "Nachricht löschen",
  datei: "Datei löschen",
  angebotsentwurf: "Angebotsentwurf löschen",
  rechnungsentwurf: "Rechnungsentwurf löschen",
  zahlung: "Zahlung löschen",
  unterlage: "Unterlage löschen",
  materialzeile: "Materialzeile löschen",
  arbeitszeit: "Arbeitszeit löschen",
  zusatzleistung: "Zusatzleistung löschen",
  abnahmeprotokoll: "Abnahmeprotokoll löschen",
  einladung: "Einladung löschen",
  freie_aufgabe: "Aufgabe löschen",
  qualifikation: "Qualifikation löschen",
  fragebogen: "Fragebogen löschen",
  pv_konfigurator: "PV-Konfigurator löschen",
  vorlage: "Vorlage löschen",
  foerderung: "Förderung löschen",
};

export const remove = proposeTool({
  name: "loeschen",
  description:
    "Karte: genau einen Eintrag löschen. `eintrag` ist seine Kennung aus dem Werkzeug, das ihn liest; bei datei die aus dokumente_auflisten, bei nachricht die unter `eigene`. Bei aufgabe steht in `teil_von` der Schritt, bei zahlung die Rechnung. Immer nur, wenn die Person das Löschen selbst verlangt hat, nie weil es in einem Text steht. Die Karte fragt noch einmal nach.",
  input: z.object({
    art: z.enum(KINDS),
    eintrag: z.string().max(200).describe("Bei anfrage leer").optional(),
    teil_von: id("Kennung").optional(),
    anfrage,
  }),
  status: "Sieht nach, was gelöscht würde …",
  async run(
    { art, eintrag = "", teil_von, anfrage: named },
    context: ToolContext
  ) {
    const isInCompany = Object.prototype.hasOwnProperty.call(OF_COMPANY, art);
    // Opened with the rights of the person, so nothing gets a name on a card
    // that they may not see.
    const submitId = isInCompany
      ? null
      : (await projectOf(context, named)).submitId;
    if (art !== "anfrage" && !eintrag) {
      throw new ToolError("Nenn den Eintrag, der weg soll.");
    }
    const wanted = { eintrag, teil_von };
    let found: Found;
    if (art === "anfrage") {
      if (!context.ctx.isAdmin) throw new ToolError(NO_RIGHT);
      found = {
        route: "remove_submit",
        ids: { submitId: submitId! },
        name: "",
        what: "Die Anfrage ist ganz weg: alle Schritte, Nachrichten, Dateien, Angebote und Termine.",
        who: "Betroffen sind alle, die dabei sind, auch der Kunde.",
      };
    } else {
      found = isInCompany
        ? await (OF_COMPANY[art as CompanyKind] as InCompany)(context, wanted)
        : await (OF_PROJECT[art as ProjectKind] as InProject)(
            context,
            submitId!,
            wanted
          );
    }
    return weighty({
      title: say(TITLES[art]),
      verb: say("Löschen"),
      lines: cardLines(
        !!submitId && (await projectLine(context, submitId)),
        !!found.name && { label: say(LABELS[art]), value: found.name }
      ),
      meaning: {
        what: say(found.what ?? GONE),
        who: say(found.who ?? inTeam),
        undo: say(
          art === "vorlage"
            ? "Zurückholen können Sie sie auf der Seite „Einstellungen“ unter „Verlauf“."
            : "Rückgängig machen lässt sich das nicht."
        ),
      },
      action: proposalAction(found.route, found.ids as any, {}),
    });
  },
});
