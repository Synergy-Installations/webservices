import { z } from "zod";
import {
  canManageOffers,
  canSearchUsers,
  canSeeContacts,
  canSeePrices,
  canViewMontageCalendar,
  deriveAccess,
} from "@com.synergy/frontend-backend-dashboard/access";
import { formatDollars } from "@com.synergy/frontend-backend-dashboard/ai/prices";
import type { AiUsageOverview } from "@com.synergy/frontend-backend-dashboard/ai/usage";
import {
  dayLabel,
  momentLabel,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import type {
  Quote,
  SubscriptionPage,
} from "@com.synergy/frontend-backend-dashboard/billing/pages";
import { ROOMS } from "@com.synergy/frontend-backend-dashboard/billing/rooms";
import type { CheckEntry } from "@com.synergy/frontend-backend-dashboard/closing/weeklyCheck";
import { parseHelpText } from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import {
  ACCEPTANCE_RESULTS,
  type AcceptanceInput,
  parseAcceptance,
} from "@com.synergy/frontend-backend-dashboard/documents/acceptance";
import type { SignedRow } from "@com.synergy/frontend-backend-dashboard/documents/signatures";
import { newKey } from "@com.synergy/frontend-backend-dashboard/forms/keys";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { helpTopics, partsOf } from "@com.synergy/frontend-ui/helpTopics";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as accessLogRoute } from "../../admin/fileAccess/route";
import { GET as evaluationRoute } from "../../evaluation/route";
import { GET as fundingRoute } from "../../funding/route";
import { GET as helpRoute } from "../../help/route";
import { GET as meRoute } from "../../me/route";
import { GET as newsRoute } from "../../news/route";
import { GET as usageRoute } from "../../settings/ai-usage/route";
import { POST as quoteRoute } from "../../subscription/quote/route";
import { GET as subscriptionRoute } from "../../subscription/route";
import { GET as signaturesRoute } from "../../submits/[id]/signatures/route";
import { GET as checkRoute } from "../../weekly-check/route";
import { callRoute, readRoute, submitOf, type ToolContext } from "../_context";
import { cardLines, projectLine } from "../_tools/_cards";
import { anfrage, day, id } from "../_tools/_inputs";
import { readPart } from "../_tools/order";
import { needed, readingTool, valid, weighty } from "./_area";

const dollars = (tenths: number | null): string =>
  tenths === null
    ? "nicht gezählt"
    : `ungefähr ${formatDollars(tenths)} (US-Dollar)`;

/* Evaluation --------------------------------------------------------- */

export const readEvaluation = readingTool({
  name: "auswertung_lesen",
  text: "Zahlen und Kontrollen der Firma. Die Zahlen sind fertig gerechnet; rechne nichts dazu.",
  status: "Liest die Auswertung …",
  uses: ["von", "bis", "leistung"],
  readings: {
    auswertung: {
      text: "Anfragen, Angebote, Umsatz, Zahlungen, Stunden und Auslastung der Teams von `von` bis `bis` (beide nötig). Bei mehreren Leistungen auch ihr Vergleich; mit `leistung` zählen nur Projekte mit dieser",
      route: evaluationRoute,
      at: ({ von, bis, leistung }) => ({
        path: "evaluation",
        query: {
          from: needed(von, "Nenn den ersten Tag."),
          to: needed(bis, "Nenn den letzten Tag."),
          service: leistung,
        },
      }),
    },
    pruefliste: {
      text: "was liegen geblieben ist oder nicht zusammenpasst",
      route: checkRoute,
      at: () => ({ path: "weekly-check" }),
      pick: ({ open }: { open: CheckEntry[] }) =>
        open.map(({ key, title, text, path }) => ({
          punkt: key,
          title,
          text,
          seite: path,
        })),
    },
    dateizugriffe: {
      text: "wer zuletzt welche Datei geöffnet hat (nur Administratoren)",
      route: accessLogRoute,
      at: () => ({ path: "admin/fileAccess" }),
    },
    foerderungen: {
      text: "Förderungen, die der Berater auf der Website nennt",
      route: fundingRoute,
      at: () => ({ path: "funding" }),
    },
  },
});

export const settleCheck = proposeTool({
  name: "pruefliste_abhaken",
  description:
    "Karte: einen Punkt der Prüfliste als erledigt abhaken oder bis zu einem Tag ausblenden.",
  input: z.object({
    punkt: z.string().max(200).describe("Aus auswertung_lesen (pruefliste)"),
    ausblenden_bis: day("Sonst gilt er als erledigt").optional(),
  }),
  status: "Sucht den Punkt …",
  async run({ punkt, ausblenden_bis }, context: ToolContext) {
    const { open } = await readRoute<{ open: CheckEntry[] }>(
      context,
      checkRoute,
      { path: "weekly-check" }
    );
    const { title: point, text: about } = needed(
      open.find(({ key }) => key === punkt),
      "Diesen Punkt gibt es nicht mehr."
    );
    return {
      title: say(ausblenden_bis ? "Punkt ausblenden" : "Punkt abhaken"),
      lines: cardLines(
        { label: say("Punkt"), value: say(point) },
        { label: say("Worum es geht"), value: say(about) },
        !!ausblenden_bis && {
          label: say("Ausblenden bis"),
          value: say(dayLabel(ausblenden_bis) ?? ""),
        }
      ),
      action: proposalAction(
        "checkNote",
        {},
        ausblenden_bis
          ? { key: punkt, kind: "ignore", until: ausblenden_bis }
          : { key: punkt, kind: "done" }
      ),
    };
  },
});

/* Signatures --------------------------------------------------------- */

export const readSignatures = readingTool({
  name: "unterschriften_lesen",
  text: "Was bei einer Anfrage unterschrieben ist und welche Abnahmeprotokolle vorbereitet sind. Unterschreiben können Menschen nur selbst, auf der Seite der Unterlagen.",
  status: "Liest die Unterschriften …",
  uses: ["anfrage"],
  readings: {
    alles: {
      text: "Unterschriebenes und Entwürfe",
      route: signaturesRoute,
      at: ({ anfrage: named }, context) => {
        const submitId = submitOf(context, named);
        return {
          path: `submits/${submitId}/signatures`,
          params: { id: submitId },
        };
      },
      pick: ({ signed, drafts }) => ({
        unterschrieben: signed,
        entwuerfe: drafts,
      }),
    },
  },
});

export const draftAcceptance = proposeTool({
  name: "abnahme_vorbereiten",
  description:
    "Karte: ein Abnahmeprotokoll als Entwurf anlegen, mit Mängeln und Fristen. Unterschrieben wird es danach vor Ort am Gerät. Nur, was die Person gesagt hat.",
  input: z.object({
    anfrage,
    tag: day("Tag der Abnahme").optional(),
    ort: z.string().max(200).optional(),
    dabei: z.string().max(500).describe("Wer dabei war").optional(),
    was: z.string().max(2000).describe("Was angesehen wurde").optional(),
    ergebnis: z
      .enum(
        Object.keys(ACCEPTANCE_RESULTS) as [keyof typeof ACCEPTANCE_RESULTS]
      )
      .describe(
        Object.entries(ACCEPTANCE_RESULTS)
          .map(([key, text]) => `${key}: ${text}`)
          .join("; ")
      )
      .optional(),
    anmerkungen: z.string().max(4000).optional(),
    maengel: z
      .array(
        z.object({
          text: z.string().max(1000),
          bis: day("Behoben bis").optional(),
        })
      )
      .max(50)
      .optional(),
  }),
  status: "Bereitet das Abnahmeprotokoll vor …",
  async run(input, context: ToolContext) {
    const submitId = submitOf(context, input.anfrage);
    const { mayWrite, start } = await readPart<{
      mayWrite: boolean;
      start: AcceptanceInput | null;
    }>(context, signaturesRoute, submitId, "signatures");
    if (!mayWrite || !start) {
      throw new ToolError(
        "Ein Abnahmeprotokoll legt hier nur Büro oder Montageteam an."
      );
    }
    const value = valid(
      parseAcceptance(
        {
          ...start,
          ...(input.tag ? { day: input.tag } : {}),
          ...(input.ort ? { place: input.ort } : {}),
          ...(input.dabei ? { people: input.dabei } : {}),
          ...(input.was ? { scope: input.was } : {}),
          ...(input.ergebnis ? { result: input.ergebnis } : {}),
          ...(input.anmerkungen ? { remarks: input.anmerkungen } : {}),
          ...(input.maengel
            ? {
                defects: input.maengel.map(({ text, bis }) => ({
                  id: newKey("mangel"),
                  text,
                  dueDate: bis ?? null,
                  photos: [],
                })),
              }
            : {}),
        },
        submitId
      )
    );
    return {
      title: say("Abnahmeprotokoll vorbereiten"),
      lines: cardLines(
        await projectLine(context, submitId),
        { label: say("Tag"), value: say(dayLabel(value.day) ?? "") },
        !!value.place && { label: say("Ort"), value: value.place },
        !!value.people && { label: say("Dabei"), value: value.people },
        !!value.scope && { label: say("Angesehen"), value: value.scope },
        !!value.result && {
          label: say("Ergebnis"),
          value: say(ACCEPTANCE_RESULTS[value.result]),
        },
        !!value.defects.length && {
          label: say("Mängel"),
          value: value.defects
            .map(({ text, dueDate }) =>
              dueDate ? `${text} (${say(`bis ${dayLabel(dueDate)}`)})` : text
            )
            .join("\n"),
        },
        !!value.remarks && { label: say("Anmerkungen"), value: value.remarks },
        {
          label: say("Danach"),
          value: say("Ein Entwurf. Unterschrieben wird vor Ort."),
        }
      ),
      action: proposalAction("acceptanceNew", { submitId }, { ...value }),
    };
  },
});

export const sendSigned = proposeTool({
  name: "unterschriebenes_schicken",
  description:
    "Karte: PDF und E-Mails zu etwas Unterschriebenem noch einmal erstellen und schicken, wenn sie nicht angekommen sind.",
  input: z.object({ anfrage, unterschrift: id("Kennung") }),
  status: "Sucht die Unterschrift …",
  async run({ anfrage: named, unterschrift }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const { mayWrite, signed } = await readPart<{
      mayWrite: boolean;
      signed: SignedRow[];
    }>(context, signaturesRoute, submitId, "signatures");
    if (!mayWrite) {
      throw new ToolError("Das verschickt hier nur Büro oder Montageteam.");
    }
    const found = needed(
      signed.find(({ _id }) => _id === unterschrift),
      "Das gibt es hier nicht."
    );
    return weighty({
      title: say("Unterschriebenes verschicken"),
      verb: say("Schicken"),
      lines: cardLines(
        await projectLine(context, submitId),
        { label: say("Was"), value: say(found.title) },
        {
          label: say("Unterschrieben"),
          value: [say(momentLabel(found.signedAt)), ...found.names].join(", "),
        }
      ),
      meaning: {
        what: say("Das PDF wird noch einmal erstellt und verschickt."),
        who: say("Es geht an den Kunden und an das Büro."),
        undo: say("Eine E-Mail lässt sich nicht zurückholen."),
      },
      action: proposalAction(
        "signedSend",
        { submitId, signedId: found._id },
        {}
      ),
    });
  },
});

/* Subscription -------------------------------------------------------- */

const SUBSCRIPTION_PAGE = "/dashboard/einstellungen/abo";
const INTERVALS = { month: "Im Monat", year: "Im Jahr" } as const;

const planView = (plan: SubscriptionPage["plans"][number]) => ({
  kennung: plan.id,
  name: plan.name,
  beschreibung: plan.description,
  punkte: plan.points,
  imMonatNetto: plan.monthCents === null ? null : formatCents(plan.monthCents),
  imJahrNetto: plan.yearCents === null ? null : formatCents(plan.yearCents),
});

export const readSubscription = readingTool({
  name: "abo_lesen",
  text: `Abo und Verbrauch der Firma (nur Administratoren). Bestellen, kündigen, Zahlungsmittel und Rechnungsdaten gehen nur auf der Seite ${SUBSCRIPTION_PAGE}.`,
  status: "Liest das Abo …",
  readings: {
    paket: {
      text: "das jetzige Paket, was es kostet und wie viel davon verbraucht ist",
      route: subscriptionRoute,
      at: () => ({ path: "subscription" }),
      pick: ({
        subscription,
        usage,
        isOrder,
        lentPlanName,
      }: SubscriptionPage) => ({
        paket: subscription.planName || lentPlanName || "Keines",
        laeuft: !isOrder,
        stand: subscription.state,
        abrechnung: INTERVALS[subscription.interval],
        nettoCents: subscription.netCents,
        zusaetzlichePersonen: subscription.persons,
        naechsteRechnung: subscription.periodEnd,
        endetDann: subscription.cancelAtPeriodEnd,
        geplant: subscription.planned,
        verbraucht: usage.map(({ room, used, most }) => ({
          was: ROOMS[room],
          benutzt: used,
          hoechstens: most ?? "ohne Grenze",
        })),
        seite: SUBSCRIPTION_PAGE,
      }),
    },
    pakete: {
      text: "welche Pakete es gibt und was darin ist",
      route: subscriptionRoute,
      at: () => ({ path: "subscription" }),
      pick: ({ plans }: SubscriptionPage) => plans.map(planView),
    },
    verbrauch_claude: {
      text: "wie oft der Assistent und andere Funktionen Claude gefragt haben",
      route: usageRoute,
      at: () => ({ path: "settings/ai-usage" }),
      pick: ({ limitCalls, limit, months }: AiUsageOverview) => ({
        // The two assistants have limits of their own.
        zaehltFuerDieGrenze: `${limitCalls} Aufrufe, ${limit === null ? "ohne Grenze" : `höchstens ${limit}`}`,
        monate: months.map(({ month, calls, cost, rows }) => ({
          monat: month,
          aufrufe: calls,
          kosten: dollars(cost),
          davon: rows.map((row) => ({
            wofuer: row.name,
            aufrufe: row.calls,
            fehlgeschlagen: row.failed,
            kosten: dollars(row.cost),
          })),
        })),
      }),
    },
  },
});

export const changePlan = proposeTool({
  name: "paket_wechseln",
  description: `Karte: von einem laufenden Paket in ein anderes wechseln, oder die Zahl der zusätzlichen Personen ändern. Bezahlt wird mit dem Zahlungsmittel, das schon hinterlegt ist. Das erste Paket bestellt man auf der Seite ${SUBSCRIPTION_PAGE}.`,
  input: z.object({
    paket: id("Kennung aus abo_lesen (pakete)"),
    abrechnung: z.enum(["month", "year"]).optional(),
    zusaetzliche_personen: z.number().int().min(0).max(1000).optional(),
  }),
  status: "Rechnet den Wechsel aus …",
  async run(input, context: ToolContext) {
    const page = await readRoute<SubscriptionPage>(context, subscriptionRoute, {
      path: "subscription",
    });
    if (page.isOrder) {
      throw new ToolError(
        `Im Moment läuft kein Paket. Bestellen geht nur auf der Seite ${SUBSCRIPTION_PAGE}.`
      );
    }
    const plan = needed(
      page.plans.find(({ id: key }) => key === input.paket),
      "Dieses Paket gibt es nicht."
    );
    const choice = {
      planId: plan.id,
      interval: input.abrechnung ?? page.subscription.interval,
      persons: input.zusaetzliche_personen ?? page.subscription.persons,
    };
    const response = await callRoute(context, quoteRoute, {
      path: "subscription/quote",
      body: choice,
    });
    const answer = await response.json().catch(() => null);
    if (!response.ok || !answer?.data) {
      throw new ToolError(answer?.error ?? "Dieser Wechsel geht gerade nicht.");
    }
    const quote = answer.data as Quote;
    const isNow = quote.timing === "now";
    return weighty({
      title: say("Paket wechseln"),
      verb: say("Wechseln"),
      lines: cardLines(
        { label: say("Bisher"), value: page.subscription.planName },
        { label: say("Neu"), value: plan.name },
        !!choice.persons && {
          label: say("Zusätzliche Personen"),
          value: String(choice.persons),
        },
        {
          label: say(INTERVALS[quote.interval]),
          value: say(
            `${formatCents(quote.netCents)} netto, ${formatCents(quote.grossCents)} mit Steuer`
          ),
        },
        isNow && {
          label: say("Jetzt zu bezahlen"),
          value: formatCents(quote.dueCents),
        },
        !!quote.tooMuch.length && {
          label: say("Zu viel für das neue Paket"),
          value: quote.tooMuch
            .map(
              ({ room, used, most }) =>
                `${say(ROOMS[room])}: ${say(`${used} von ${most}`)}`
            )
            .join("\n"),
        }
      ),
      meaning: {
        what: say(
          isNow
            ? "Der Wechsel gilt sofort und wird gleich verrechnet."
            : "Der Wechsel gilt ab der nächsten Rechnung."
        ),
        who: say("Betroffen ist die ganze Firma."),
        undo: say(
          isNow
            ? "Sie können später wieder wechseln; bezahlte Beträge kommen nicht zurück."
            : `Bis dahin können Sie ihn auf der Seite „Abo“ wieder streichen.`
        ),
      },
      action: proposalAction("planChange", {}, { ...choice, at: quote.at }),
    });
  },
});

/* Help ---------------------------------------------------------------- */

export const readHelp = readingTool({
  name: "hilfe_lesen",
  text: "Wie das Dashboard bedient wird. Für jede Frage „Wie mache ich …?“ und „Wo finde ich …?“ zuerst hier nachsehen.",
  status: "Sieht in der Hilfe nach …",
  uses: ["suche"],
  readings: {
    themen: {
      text: "alle Themen der Hilfe",
      route: meRoute,
      at: () => ({ path: "me" }),
      pick: (me, _input, context) =>
        topicsFor(me, context).map(({ key, title, short }) => ({
          schluessel: key,
          titel: say(title),
          kurz: say(short),
          seite: `/dashboard/hilfe/${key}`,
        })),
      isRaw: true,
    },
    thema: {
      text: "ein Thema ganz, `suche` ist sein Schlüssel",
      route: meRoute,
      at: () => ({ path: "me" }),
      pick: (me, { suche }, context) => {
        const topic = needed(
          topicsFor(me, context).find(({ key }) => key === suche),
          "Dieses Thema gibt es nicht."
        );
        return {
          // As they stand on the pages, with the names of the buttons.
          titel: say(topic.title),
          kurz: say(topic.short),
          teile: partsOf(topic, isOnFor(me)).map(({ title, steps, text }) => ({
            titel: say(title),
            schritte: steps?.map((step) => say(step)),
            text: text?.map((line) => say(line)),
          })),
          seite: `/dashboard/hilfe/${topic.key}`,
        };
      },
      isRaw: true,
    },
    meine_fragen: {
      text: "Fragen an den Betreiber und seine Antworten",
      route: helpRoute,
      at: () => ({ path: "help" }),
    },
    neues: {
      text: "was im Dashboard neu ist",
      route: newsRoute,
      at: () => ({ path: "news" }),
    },
  },
});

const isOnFor = (me: any) => (key: string) => !!me.features?.[key];

/** The topics this person sees on the page „Hilfe“. */
function topicsFor(me: any, { isApp }: ToolContext) {
  // As the page does it, see useAccess.
  const ctx = deriveAccess({
    userId: me.userId,
    dbUserId: me.dbUserId,
    accessRights: me.accessRights,
    montageTeamId: me.montageTeam?._id ?? null,
    worksHere: me.worksHere,
    company: me.company,
  });
  return helpTopics(
    {
      isAdmin: !!me.isAdmin,
      isOperator: ctx.isOperator,
      isMontageAdmin: !!me.isMontageAdmin,
      canViewMontageCalendar: canViewMontageCalendar(ctx),
      canSeePrices: canSeePrices(ctx),
      canManageOffers: canManageOffers(ctx),
      canSeeContacts: canSeeContacts(ctx),
      canSearchUsers: canSearchUsers(ctx),
      canSignUpTeam: me.role === "customer",
      isWithoutCompany: !me.companies?.length,
      hasJobs: !!me.hasJobs,
      isInApp: isApp,
    },
    isOnFor(me)
  );
}

export const askOperator = proposeTool({
  name: "betreiber_fragen",
  description:
    "Karte: eine Frage oder einen Fehler an den Betreiber des Dashboards schicken, oder bei einer offenen Frage weiterschreiben. Erst, wenn die Hilfe nicht reicht. Zugang für Hilfe gibt die Person nur selbst: /dashboard/hilfe/frage.",
  input: z.object({
    text: z.string().max(2000),
    frage: id(
      "Kennung einer offenen Frage, um dort weiterzuschreiben"
    ).optional(),
  }),
  status: "Bereitet die Frage vor …",
  async run({ text, frage }, context: ToolContext) {
    // Refuses whoever may not ask.
    await readRoute(context, helpRoute, { path: "help" });
    const checked = parseHelpText({ text });
    if ("error" in checked) throw new ToolError(checked.error);
    return weighty({
      title: say(frage ? "Weiterschreiben" : "Frage an den Betreiber"),
      verb: say("Schicken"),
      lines: [
        {
          label: say("Text"),
          value: checked.text,
          edit: { field: "text", type: "longText" as const, maxLength: 2000 },
        },
      ],
      meaning: {
        what: say(
          "Die Frage geht an den Betreiber. Die Antwort steht dann unter „Hilfe“."
        ),
        who: say("Der Betreiber liest den Text und den Namen der Firma."),
        undo: say("Zurückholen lässt sie sich nicht."),
      },
      action: frage
        ? proposalAction(
            "helpAnswer",
            { requestId: frage },
            { text: checked.text }
          )
        : proposalAction("helpAsk", {}, { text: checked.text, page: "" }),
    });
  },
});
