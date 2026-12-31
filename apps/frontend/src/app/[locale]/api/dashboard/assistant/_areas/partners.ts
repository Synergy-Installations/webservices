import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { z } from "zod";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  dayLabel,
  spanLabel,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import { contactDataOf } from "@com.synergy/frontend-backend-dashboard/assistant/redact";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { invoiceTotals } from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  formatCents,
  parseEuro,
} from "@com.synergy/frontend-backend-dashboard/platform/money";
import {
  type Availability,
  parseAvailability,
  WEEKDAYS,
} from "@com.synergy/frontend-backend-dashboard/portal/availability";
import {
  ASSIGNMENT_LEVELS,
  parseAssignment,
  parseNote,
  QUALIFICATION_KINDS,
} from "@com.synergy/frontend-backend-dashboard/portal/guestRules";
import type {
  GuestJob,
  OwnerAssignment,
} from "@com.synergy/frontend-backend-dashboard/portal/guestViews";
import {
  parseQualification,
  type QualificationView,
} from "@com.synergy/frontend-backend-dashboard/portal/qualifications";
import { SETTLEMENT_KINDS } from "@com.synergy/frontend-backend-dashboard/portal/settlement";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as availabilityRoute } from "../../crew/availability/route";
import { GET as qualificationsRoute } from "../../crew/qualifications/route";
import { GET as customerProjectsRoute } from "../../customer-projects/route";
import { GET as guestDaysRoute } from "../../guest-companies/[companyId]/availability/route";
import { GET as knownRoute } from "../../guest-companies/route";
import { GET as jobInvoicesRoute } from "../../jobs/[jobId]/invoices/route";
import { GET as jobsCalendarRoute } from "../../jobs/calendar/route";
import { GET as jobsRoute } from "../../jobs/route";
import { GET as guestsRoute } from "../../submits/[id]/guests/route";
import { readRoute, submitOf, type ToolContext } from "../_context";
import { cardLines, projectLine } from "../_tools/_cards";
import { anfrage, day, id } from "../_tools/_inputs";
import { readPart } from "../_tools/order";
import { needed, readingTool, valid, weighty } from "./_area";

const companyId = z
  .string()
  .regex(/^[A-Za-z0-9]{1,64}$/)
  .describe("Kennung der Firma aus partnerfirmen_lesen (bekannte_firmen)");

export const readPartners = readingTool({
  name: "partnerfirmen_lesen",
  text: "Zusammenarbeit mit anderen Firmen: wen diese Firma beauftragt hat, welche Aufträge sie selbst von anderen hat, und was ihre Leute dafür brauchen.",
  status: "Liest die Aufträge zwischen Firmen …",
  uses: ["anfrage", "kennung", "firma", "von"],
  readings: {
    firmen_einer_anfrage: {
      text: "welche Firmen bei einer Anfrage beauftragt sind, mit Stand und Rückfragen",
      route: guestsRoute,
      at: (input, context) => {
        const submitId = submitOf(context, input.anfrage);
        return {
          path: `submits/${submitId}/guests`,
          params: { id: submitId },
        };
      },
    },
    bekannte_firmen: {
      text: "Firmen, mit denen schon gearbeitet wurde",
      route: knownRoute,
      at: () => ({ path: "guest-companies" }),
    },
    freie_tage_einer_firma: {
      text: "wann eine bekannte Firma frei ist, wenn sie das zeigt: mit `firma`, ab `von`, sonst ab heute",
      route: guestDaysRoute,
      at: ({ firma, von }) => {
        const known = needed(firma, "Nenn die Kennung der Firma.");
        return {
          path: `guest-companies/${known}/availability`,
          params: { companyId: known },
          query: { from: von ?? todayInVienna() },
        };
      },
    },
    unsere_auftraege: {
      text: "Aufträge, die diese Firma von anderen hat, und ihre eigenen Leute mit Kennung",
      route: jobsRoute,
      at: () => ({ path: "jobs" }),
    },
    auftragskalender: {
      text: "diese Aufträge als Kalender, ab `von`, sonst ab heute",
      route: jobsCalendarRoute,
      at: ({ von }) => ({
        path: "jobs/calendar",
        query: { from: von ?? todayInVienna() },
      }),
    },
    rechnungen_zum_auftrag: {
      text: "was diese Firma für einen Auftrag verrechnet hat, `kennung` ist der Auftrag",
      route: jobInvoicesRoute,
      at: ({ kennung }) => {
        const jobId = needed(kennung, "Nenn die Kennung des Auftrags.");
        return { path: `jobs/${jobId}/invoices`, params: { jobId } };
      },
      pick: ({ issuer: _, ...data }) => ({
        ...data,
        invoices: data.invoices.map(
          ({ issuer: _own, content, ...invoice }: any) => ({
            ...invoice,
            titel: content.title,
            zeilen: content.lines,
            zuZahlen: formatCents(invoiceTotals(content).due.grossCents),
          })
        ),
      }),
    },
    verfuegbarkeit: {
      text: "an welchen Tagen diese Firma Leute frei hat",
      route: availabilityRoute,
      at: () => ({ path: "crew/availability" }),
      pick: ({ week, exceptions, isShared }) => ({
        leuteJeWochentag: Object.fromEntries(
          WEEKDAYS.map((name, at) => [name, week[at]])
        ),
        ausnahmen: exceptions,
        fuerPartnerSichtbar: isShared,
      }),
    },
    qualifikationen: {
      text: "Befugnisse, Versicherungen und Kurse dieser Firma mit Ablaufdatum",
      route: qualificationsRoute,
      at: () => ({ path: "crew/qualifications" }),
    },
    projekte_als_kunde: {
      text: "Projekte, in denen diese Firma der Kunde ist, und wer von ihr dabei ist",
      route: customerProjectsRoute,
      at: () => ({ path: "customer-projects" }),
    },
  },
});

/* ------------------------------------------------------------------ */
/* This company gives a job to another one                              */
/* ------------------------------------------------------------------ */

export const offerJob = proposeTool({
  name: "firma_beauftragen",
  description:
    "Karte: eine andere Firma um Mitarbeit bei einer Anfrage bitten. Entweder eine bekannte (`firma`), oder das Programm nimmt die E-Mail-Adresse aus der Frage. Schritte und Ordner, die sie sehen soll, einzeln nennen.",
  input: z.object({
    anfrage,
    firma: companyId.optional(),
    worum_geht_es: z.string().max(300).describe("In einem Satz"),
    von: day("Erster Tag"),
    bis: day("Letzter Tag"),
    darf: z
      .enum(Object.keys(ASSIGNMENT_LEVELS) as [keyof typeof ASSIGNMENT_LEVELS])
      .describe("work: mitarbeiten; read: nur ansehen"),
    schritte: z.array(id("Kennung")).max(30).optional(),
    ordner: z.array(id("Kennung")).max(30).optional(),
    braucht: z
      .array(
        z.enum(
          Object.keys(QUALIFICATION_KINDS) as [keyof typeof QUALIFICATION_KINDS]
        )
      )
      .describe("Nachweise, die sie haben muss")
      .optional(),
    betrag: z
      .string()
      .max(20)
      .describe("Vereinbarter Betrag, nur wenn genannt")
      .optional(),
  }),
  status: "Bereitet den Auftrag vor …",
  async run(input, context: ToolContext) {
    const submitId = submitOf(context, input.anfrage);
    // Refuses whoever may not let a company in.
    await readPart(context, guestsRoute, submitId, "guests");
    const known = input.firma
      ? needed(
          (
            await readRoute<{ id: string; name: string }[]>(
              context,
              knownRoute,
              { path: "guest-companies" }
            )
          ).find((entry) => entry.id === input.firma),
          "Mit dieser Firma wurde noch nicht gearbeitet."
        )
      : null;
    const address = known
      ? ""
      : needed(
          contactDataOf(context.question).emails[0],
          "Frag nach der E-Mail-Adresse der Firma, oder nenn eine bekannte."
        );
    const job = valid(
      parseAssignment({
        guestCompanyId: known?.id ?? null,
        emailAddress: address,
        scope: input.worum_geht_es,
        from: input.von,
        to: input.bis,
        level: input.darf,
        stepIds: input.schritte ?? [],
        vaultIds: input.ordner ?? [],
        requirements: input.braucht ?? [],
        amountCents: input.betrag ? parseEuro(input.betrag) : null,
      })
    );
    const who = known?.name ?? address;
    return weighty({
      title: say("Firma beauftragen"),
      verb: say("Auftrag anbieten"),
      lines: cardLines(
        await projectLine(context, submitId),
        { label: say("Firma"), value: who },
        {
          label: say("Worum es geht"),
          value: job.scope,
          edit: { field: "scope", type: "text", maxLength: 300 },
        },
        { label: say("Wann"), value: say(spanLabel(job.from, job.to) ?? "") },
        { label: say("Darf"), value: say(ASSIGNMENT_LEVELS[job.level].name) },
        !!(job.stepIds.length + job.vaultIds.length) && {
          label: say("Sieht"),
          value: say(
            `${job.stepIds.length} Schritte, ${job.vaultIds.length} Ordner und alles, was in der Anfrage freigegeben ist`
          ),
        },
        !!job.requirements.length && {
          label: say("Braucht"),
          value: job.requirements
            .map((kind) => say(QUALIFICATION_KINDS[kind]))
            .join(", "),
        },
        job.amountCents !== null && {
          label: say("Betrag"),
          value: formatCents(job.amountCents),
        }
      ),
      meaning: {
        what: say(
          "Die Firma bekommt das Angebot; nimmt sie es an, sieht sie das Projekt."
        ),
        who: say(`Eine E-Mail geht an ${who}.`),
        undo: say(
          "Den Auftrag können Sie später beenden, die E-Mail nicht zurückholen."
        ),
      },
      action: proposalAction("guestOffer", { submitId }, { ...job }),
    });
  },
});

export const changeGuest = proposeTool({
  name: "firmenauftrag_aendern",
  description:
    "Karte: die Rückfrage einer beauftragten Firma beantworten oder ihren Auftrag beenden. Danach sieht sie das Projekt nicht mehr.",
  input: z.object({
    anfrage,
    auftrag: id("Kennung aus partnerfirmen_lesen (firmen_einer_anfrage)"),
    aktion: z.enum(["antworten", "beenden"]),
    text: z.string().max(1000).optional(),
  }),
  status: "Bereitet die Änderung vor …",
  async run({ anfrage: named, auftrag, aktion, text }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const jobs = await readPart<OwnerAssignment[]>(
      context,
      guestsRoute,
      submitId,
      "guests"
    );
    const job = needed(
      jobs.find((entry) => entry.id === auftrag),
      "Diesen Auftrag gibt es hier nicht."
    );
    const who = job.company?.name ?? "die eingeladene Firma";
    const ids = { submitId, guestId: job.id };
    const lines = cardLines(
      await projectLine(context, submitId),
      { label: say("Firma"), value: who },
      { label: say("Auftrag"), value: job.scope }
    );
    if (aktion === "antworten") {
      const answer = valid(parseNote(text));
      return weighty({
        title: say("Rückfrage beantworten"),
        verb: say("Antworten"),
        lines: [
          ...lines,
          {
            label: say("Antwort"),
            value: answer,
            edit: { field: "text", type: "longText" as const, maxLength: 1000 },
          },
        ],
        meaning: {
          what: say("Die Antwort steht danach beim Auftrag."),
          who: say(`Es liest sie ${who}, auch per E-Mail.`),
          undo: say("Zurückholen lässt sie sich nicht."),
        },
        action: proposalAction("guestAnswer", ids, {
          action: "answer",
          text: answer,
        }),
      });
    }
    return weighty({
      title: say("Auftrag beenden"),
      verb: say("Beenden"),
      lines: cardLines(lines, {
        label: say("Von dort dabei"),
        value: job.people.map(({ name }) => name).join(", "),
      }),
      meaning: {
        what: say("Der Auftrag endet sofort, auch wenn er noch läuft."),
        who: say(
          `Betroffen ist ${who}: Alle ihre Leute sehen das Projekt nicht mehr.`
        ),
        undo: say("Rückgängig geht das nur mit einem neuen Auftrag."),
      },
      action: proposalAction("guestEnd", ids, { action: "end" }),
    });
  },
});

/* ------------------------------------------------------------------ */
/* This company works for another one                                   */
/* ------------------------------------------------------------------ */

async function openJob(context: ToolContext, jobId: string) {
  const { jobs, people } = await readRoute<{
    jobs: GuestJob[];
    people: { id: string; name: string }[];
  }>(context, jobsRoute, { path: "jobs" });
  const job = needed(
    jobs.find((entry) => entry.id === jobId),
    "Diesen Auftrag gibt es nicht."
  );
  return {
    job,
    people,
    lines: cardLines(
      { label: say("Von"), value: job.owner.name },
      { label: say("Auftrag"), value: job.scope },
      { label: say("Wann"), value: say(spanLabel(job.from, job.to) ?? "") }
    ),
  };
}

const auftrag = id("Kennung aus partnerfirmen_lesen (unsere_auftraege)");

export const answerJob = proposeTool({
  name: "auftrag_beantworten",
  description:
    "Karte: einen Auftrag, den diese Firma von einer anderen bekommen hat, annehmen, ablehnen, dazu nachfragen oder beenden.",
  input: z.object({
    auftrag,
    aktion: z.enum(["annehmen", "ablehnen", "nachfragen", "beenden"]),
    text: z.string().max(1000).describe("Die Rückfrage").optional(),
  }),
  status: "Bereitet die Antwort vor …",
  async run({ auftrag: wanted, aktion, text }, context: ToolContext) {
    const { job, lines } = await openJob(context, wanted);
    const question = aktion === "nachfragen" ? valid(parseNote(text)) : null;
    const who = say(`${job.owner.name} bekommt Bescheid.`);
    if (aktion === "beenden") {
      return weighty({
        title: say("Auftrag beenden"),
        verb: say("Beenden"),
        lines,
        meaning: {
          what: say("Alle Ihre Leute sehen das Projekt danach nicht mehr."),
          who,
          undo: say(
            "Rückgängig machen kann das nur die andere Firma mit einem neuen Auftrag."
          ),
        },
        action: proposalAction("jobEnd", { jobId: job.id }, { action: "end" }),
      });
    }
    const [title, verb, action, what, undo] = (
      {
        annehmen: [
          "Auftrag annehmen",
          "Annehmen",
          "accept",
          "Der Auftrag gilt damit als zugesagt.",
          "Beenden können Sie ihn später, zurücknehmen nicht.",
        ],
        ablehnen: [
          "Auftrag ablehnen",
          "Ablehnen",
          "decline",
          "Der Auftrag ist damit für Sie erledigt.",
          "Rückgängig geht das nicht.",
        ],
        nachfragen: [
          "Zum Auftrag nachfragen",
          "Fragen",
          "ask",
          "Der Auftrag wartet, bis die Frage beantwortet ist.",
          "Zurückholen lässt sich die Frage nicht.",
        ],
      } as const
    )[aktion];
    return weighty({
      title: say(title),
      verb: say(verb),
      lines: cardLines(
        lines,
        !!question && {
          label: say("Frage"),
          value: question,
          edit: { field: "text", type: "longText", maxLength: 1000 },
        }
      ),
      meaning: { what: say(what), who, undo: say(undo) },
      action: proposalAction(
        "jobAnswer",
        { jobId: job.id },
        { action, ...(question ? { text: question } : {}) }
      ),
    });
  },
});

export const sendPeople = proposeTool({
  name: "leute_zum_auftrag",
  description:
    "Karte: festlegen, wer von den eigenen Leuten bei einem Auftrag dabei ist und das Projekt der anderen Firma sieht. Immer die ganze Liste.",
  input: z.object({
    auftrag,
    personen: z.array(id("Kennung aus unsere_auftraege (people)")).max(50),
  }),
  status: "Bereitet die Liste vor …",
  async run({ auftrag: wanted, personen }, context: ToolContext) {
    const { job, people, lines } = await openJob(context, wanted);
    const names = personen.map(
      (key) =>
        needed(
          people.find((person) => person.id === key),
          "Eine dieser Personen gehört nicht zu dieser Firma."
        ).name
    );
    return weighty({
      title: say("Wer beim Auftrag dabei ist"),
      verb: say("Speichern"),
      lines: [
        ...lines,
        { label: say("Dabei"), value: names.join("\n") || say("Niemand") },
      ],
      meaning: {
        what: say("Genau diese Personen sehen danach das Projekt."),
        who: say(`Es ist ein Projekt von ${job.owner.name}.`),
        undo: say("Sie können die Liste jederzeit wieder ändern."),
      },
      action: proposalAction(
        "jobPeople",
        { jobId: job.id },
        { userIds: personen }
      ),
    });
  },
});

export const billJob = proposeTool({
  name: "auftrag_verrechnen",
  description:
    "Karte: für einen Auftrag einer anderen Firma einen Rechnungsentwurf beginnen oder den fertigen Entwurf schicken. Beträge kommen aus dem Auftrag und den Stunden.",
  input: z.object({
    auftrag,
    aktion: z.enum(["entwurf", "teilrechnung_entwurf", "schicken"]),
    rechnung: id(
      "Beim Schicken: Kennung aus partnerfirmen_lesen (rechnungen_zum_auftrag)"
    ).optional(),
  }),
  status: "Bereitet die Abrechnung vor …",
  async run({ auftrag: wanted, aktion, rechnung }, context: ToolContext) {
    const { job, lines } = await openJob(context, wanted);
    const { invoices } = await readRoute<{ invoices: any[] }>(
      context,
      jobInvoicesRoute,
      { path: `jobs/${job.id}/invoices`, params: { jobId: job.id } }
    );
    if (aktion !== "schicken") {
      const kind = aktion === "entwurf" ? "full" : "partial";
      return {
        title: say(`${SETTLEMENT_KINDS[kind]} vorbereiten`),
        lines: [
          ...lines,
          {
            label: say("Danach"),
            value: say("Ein Entwurf. Es geht nichts hinaus."),
          },
        ],
        action: proposalAction("jobInvoiceDraft", { jobId: job.id }, { kind }),
      };
    }
    const invoice = needed(
      invoices.find((entry) => entry._id === rechnung),
      "Nenn die Rechnung. Diese gibt es hier nicht."
    );
    if (invoice.number)
      throw new ToolError("Diese Rechnung ist schon draußen.");
    return weighty({
      title: say("Rechnung an die Firma schicken"),
      verb: say("Schicken"),
      lines: [
        ...lines,
        {
          label: say("Betrag"),
          value: formatCents(invoiceTotals(invoice.content).due.grossCents),
        },
      ],
      meaning: {
        what: say(
          "Die Rechnung bekommt ihre Nummer und lässt sich danach nicht mehr ändern."
        ),
        who: say(`Sie geht an ${job.owner.name}.`),
        undo: say("Rückgängig geht das nur mit einem Storno."),
      },
      action: proposalAction(
        "jobInvoiceSend",
        { jobId: job.id, invoiceId: invoice._id },
        { action: "send", revision: invoice.revision }
      ),
    });
  },
});

export const saveAvailability = proposeTool({
  name: "verfuegbarkeit_aendern",
  description:
    "Karte: wie viele Leute dieser Firma an welchen Wochentagen frei sind, einzelne Ausnahmen (Urlaub: 0 Leute) und ob Partnerfirmen das sehen. Nur, was sich ändert.",
  input: z.object({
    woche: z
      .array(z.number().int().min(0).max(99))
      .length(7)
      .describe("Leute je Tag, Montag zuerst")
      .optional(),
    ausnahme: z
      .object({
        von: day("Erster Tag"),
        bis: day("Letzter Tag"),
        leute: z.number().int().min(0).max(99),
      })
      .optional(),
    fuer_partner_sichtbar: z.boolean().optional(),
  }),
  status: "Bereitet die Verfügbarkeit vor …",
  async run(input, context: ToolContext) {
    const before = await readRoute<Availability>(context, availabilityRoute, {
      path: "crew/availability",
    });
    const next = valid(
      parseAvailability({
        week: input.woche ?? before.week,
        exceptions: [
          ...before.exceptions,
          ...(input.ausnahme
            ? [
                {
                  from: input.ausnahme.von,
                  to: input.ausnahme.bis,
                  crews: input.ausnahme.leute,
                },
              ]
            : []),
        ],
        isShared: input.fuer_partner_sichtbar ?? before.isShared,
      })
    );
    return {
      title: say("Verfügbarkeit ändern"),
      lines: cardLines(
        !!input.woche && {
          label: say("Leute je Tag"),
          value: WEEKDAYS.map(
            (name, at) => `${say(name)} ${next.week[at]}`
          ).join(", "),
        },
        !!input.ausnahme && {
          label: say(
            spanLabel(input.ausnahme.von, input.ausnahme.bis) ?? "Ausnahme"
          ),
          value: say(
            input.ausnahme.leute ? `${input.ausnahme.leute} Leute` : "Niemand"
          ),
        },
        input.fuer_partner_sichtbar !== undefined && {
          label: say("Partnerfirmen"),
          value: say(
            next.isShared ? "Sehen, ob etwas frei ist" : "Sehen das nicht"
          ),
        }
      ),
      action: proposalAction("availability", {}, { ...next }),
    };
  },
});

export const saveQualification = proposeTool({
  name: "qualifikation_speichern",
  description:
    "Karte: eine Befugnis, Versicherung oder einen Kurs dieser Firma eintragen oder ändern. Den Nachweis lädt die Person auf der Seite /dashboard/montageteam hoch.",
  input: z.object({
    qualifikation: id("Kennung, um sie zu ändern").optional(),
    art: z.enum(
      Object.keys(QUALIFICATION_KINDS) as [keyof typeof QUALIFICATION_KINDS]
    ),
    name: z.string().max(120),
    gueltig_bis: day("Läuft ab am; ohne Angabe läuft sie nicht ab").optional(),
  }),
  status: "Bereitet die Qualifikation vor …",
  async run(input, context: ToolContext) {
    const { list } = await readRoute<{ list: QualificationView[] }>(
      context,
      qualificationsRoute,
      { path: "crew/qualifications" }
    );
    const stored = input.qualifikation
      ? needed(
          list.find((entry) => entry.id === input.qualifikation),
          "Diese Qualifikation gibt es nicht."
        )
      : null;
    const value = valid(
      parseQualification({
        kind: input.art,
        name: input.name,
        validUntil: input.gueltig_bis ?? null,
      })
    );
    return {
      title: say(stored ? "Qualifikation ändern" : "Qualifikation eintragen"),
      lines: cardLines(
        { label: say("Art"), value: say(QUALIFICATION_KINDS[value.kind]) },
        { label: say("Was"), value: value.name },
        {
          label: say("Gültig bis"),
          value: say(dayLabel(value.validUntil) ?? "Läuft nicht ab"),
        }
      ),
      action: stored
        ? proposalAction(
            "qualificationChange",
            { qualificationId: stored.id },
            { ...value }
          )
        : proposalAction("qualificationNew", {}, { ...value }),
    };
  },
});
