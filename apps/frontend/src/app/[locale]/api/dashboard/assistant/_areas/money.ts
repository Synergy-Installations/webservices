import { z } from "zod";
import {
  canManageOffers,
  canRelease,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  type Invoice,
  INVOICE_KINDS,
  invoiceTotals,
} from "@com.synergy/frontend-backend-dashboard/closing/invoice";
import {
  type InvoiceAccount,
  LETTERS,
  parsePayment,
  parseTermDay,
  PAYMENT_STATES,
} from "@com.synergy/frontend-backend-dashboard/closing/payments";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import { dayLabel } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as incomingRoute } from "../../incoming-invoices/route";
import { GET as paymentsRoute } from "../../payments/route";
import { GET as accountsRoute } from "../../submits/[id]/invoices/accounts/route";
import { GET as invoicesRoute } from "../../submits/[id]/invoices/route";
import { readRoute, submitOf, type ToolContext } from "../_context";
import { cardLines, projectLine } from "../_tools/_cards";
import { anfrage, day, id } from "../_tools/_inputs";
import { readPart } from "../_tools/order";
import { needed, readingTool, valid, weighty } from "./_area";

export const NO_PRICES = "Dafür fehlt das Recht „Angebote und Preise“.";
export const NO_RELEASE =
  "Dafür fehlt das Recht „Angebote, Rechnungen und Unterlagen freigeben“.";

export const readMoney = readingTool({
  name: "geld_lesen",
  text: "Rechnungen und Zahlungen. Beträge stehen fertig da, rechne nichts dazu.",
  status: "Liest Rechnungen und Zahlungen …",
  uses: ["anfrage"],
  readings: {
    offene_und_bezahlte: {
      text: "alle freigegebenen Rechnungen im Haus: offen, überfällig, bezahlt, welche Mahnung als Nächstes käme",
      route: paymentsRoute,
      at: () => ({ path: "payments" }),
      pick: ({ rows, jobs }) => ({
        rechnungen: rows.map(({ balance, ...row }: any) => ({
          ...row,
          stand: PAYMENT_STATES[balance.state as keyof typeof PAYMENT_STATES],
          ...balance,
          state: null,
        })),
        auftraegeAnSubfirmen: jobs,
        seite: "/dashboard/zahlungen",
      }),
    },
    zahlungen_einer_anfrage: {
      text: "Zahlungen, Mahnungen und Versand der Rechnungen einer Anfrage",
      route: accountsRoute,
      at: (input, context) => {
        const submitId = submitOf(context, input.anfrage);
        return {
          path: `submits/${submitId}/invoices/accounts`,
          params: { id: submitId },
        };
      },
      pick: ({ accounts }) => accounts,
    },
    rechnungen_einer_anfrage: {
      text: "Rechnungen einer Anfrage mit Kennung, Nummer, Stand und allen Zeilen",
      route: invoicesRoute,
      at: (input, context) => {
        const submitId = submitOf(context, input.anfrage);
        return {
          path: `submits/${submitId}/invoices`,
          params: { id: submitId },
        };
      },
      pick: ({ invoices }: { invoices: Invoice[] }) =>
        invoices.map((invoice) => ({
          rechnung: invoice._id,
          nummer: invoice.number,
          art: INVOICE_KINDS[invoice.content.kind],
          stand: standOf(invoice),
          ausgestelltAm: invoice.issuedOn,
          titel: invoice.content.title,
          empfaenger: invoice.content.recipient,
          zahlbarInTagen: invoice.content.paymentDays,
          zuZahlen: totalsOf(invoice),
          zeilen: invoice.content.lines,
          stornoGrund: invoice.cancels?.reason,
        })),
    },
    eingangsrechnungen: {
      text: "Rechnungen, die Subfirmen geschickt haben, mit Stand und Rückfragen",
      route: incomingRoute,
      at: () => ({ path: "incoming-invoices" }),
      pick: ({ invoices }) =>
        invoices.map(({ issuer: _, ...invoice }: any) => invoice),
    },
  },
});

function standOf({ release, cancelledBy, cancels }: Invoice): string {
  if (cancels) return "Stornorechnung";
  if (cancelledBy) return "storniert";
  return release.state === "draft" ? "Entwurf" : "freigegeben";
}

const totalsOf = ({ content }: Pick<Invoice, "content">): string =>
  formatCents(invoiceTotals(content).due.grossCents);

const rechnung = id(
  "Kennung der Rechnung aus geld_lesen (rechnungen_einer_anfrage)"
);

/** The invoice a card is about, read like on its page. */
async function openInvoice(
  context: ToolContext,
  named: string | undefined,
  invoiceId: string
) {
  const submitId = submitOf(context, named);
  const { invoices } = await readPart<{ invoices: Invoice[] }>(
    context,
    invoicesRoute,
    submitId,
    "invoices"
  );
  const invoice = needed(
    invoices.find(({ _id }) => _id === invoiceId),
    "Diese Rechnung gibt es bei dieser Anfrage nicht."
  );
  return {
    submitId,
    invoice,
    lines: cardLines(
      await projectLine(context, submitId),
      {
        label: say("Rechnung"),
        value: invoice.number ?? say(`${invoice.content.title} (Entwurf)`),
      },
      { label: say("Für"), value: invoice.content.recipient.split("\n")[0] },
      { label: say("Zu zahlen"), value: say(totalsOf(invoice)) }
    ),
  };
}

/** What went out and came in for it; needs „Zahlungen“ or „Versand“. */
async function openAccount(
  context: ToolContext,
  submitId: string,
  invoiceId: string
) {
  const { accounts, mailTo } = await readPart<{
    accounts: Record<string, InvoiceAccount>;
    mailTo: string;
  }>(context, accountsRoute, submitId, "invoices/accounts");
  return {
    mailTo,
    account: needed(
      accounts[invoiceId],
      "Diese Rechnung ist noch nicht freigegeben."
    ),
  };
}

export const draftInvoice = proposeTool({
  name: "rechnung_entwerfen",
  description:
    "Karte: ein neuer Entwurf einer Rechnung zu einer Anfrage. Die Beträge rechnet das Programm aus dem Angebot und den Entscheidungen im Abschluss. Bearbeitet und geprüft wird er auf der Seite Abschluss.",
  input: z.object({
    anfrage,
    art: z
      .enum(["nach_arbeit", "anzahlung", "teilrechnung", "korrektur"])
      .describe(
        "nach_arbeit: Schlussrechnung. korrektur: neu nach einem Storno, mit `rechnung`."
      ),
    prozent: z
      .number()
      .min(1)
      .max(100)
      .describe("Nur bei einer Anzahlung: Anteil vom Angebot")
      .optional(),
    rechnung: rechnung.optional(),
  }),
  status: "Bereitet eine Rechnung vor …",
  async run(input, context: ToolContext) {
    if (!canManageOffers(context.ctx)) throw new ToolError(NO_PRICES);
    const submitId = submitOf(context, input.anfrage);
    const { hasOffer } = await readPart(
      context,
      invoicesRoute,
      submitId,
      "invoices"
    );
    const { art } = input;
    if ((art === "anzahlung" || art === "teilrechnung") && !hasOffer) {
      throw new ToolError("Dafür braucht es ein angenommenes Angebot.");
    }
    const old =
      art === "korrektur"
        ? await openInvoice(
            context,
            submitId,
            needed(input.rechnung, "Nenn die stornierte Rechnung.")
          )
        : null;
    const percent =
      art === "anzahlung"
        ? String(needed(input.prozent, "Wie viel Prozent vom Angebot?"))
        : null;
    return {
      title: say("Rechnung entwerfen"),
      lines: cardLines(
        await projectLine(context, submitId),
        {
          label: say("Art"),
          value: say(
            {
              nach_arbeit: "Schlussrechnung nach der Arbeit",
              anzahlung: `Anzahlung, ${percent} % vom Angebot`,
              teilrechnung: "Teilrechnung",
              korrektur: `Neu statt ${old?.invoice.number}`,
            }[art]
          ),
        },
        {
          label: say("Danach"),
          value: say("Ein Entwurf. Es geht nichts hinaus."),
        }
      ),
      action: proposalAction(
        "invoiceDraft",
        { submitId },
        art === "nach_arbeit"
          ? { from: "work" }
          : art === "anzahlung"
            ? { from: "advance", percent: percent as string }
            : art === "teilrechnung"
              ? { from: "partial" }
              : { from: "correct", invoiceId: old?.invoice._id }
      ),
    };
  },
});

export const handleInvoice = proposeTool({
  name: "rechnung_ausfuehren",
  description:
    "Karte: eine Rechnung freigeben, verschicken, mahnen, als verschickt vermerken oder stornieren. Immer nur eine Sache; die Person bestätigt jede einzeln. Welche Mahnung dran ist, bestimmt das Programm. Die E-Mail-Adresse steht auf der Karte, du bekommst sie nicht.",
  input: z.object({
    anfrage,
    rechnung,
    aktion: z.enum([
      "freigeben",
      "verschicken",
      "als_verschickt_vermerken",
      "mahnen",
      "stornieren",
    ]),
    grund: z.string().max(500).describe("Nur beim Stornieren").optional(),
    frist: day(
      "Nur beim Mahnen: neuer letzter Zahltag, sonst der übliche"
    ).optional(),
  }),
  status: "Bereitet die Rechnung vor …",
  async run(input, context: ToolContext) {
    if (!canRelease(context.ctx)) throw new ToolError(NO_RELEASE);
    const { submitId, invoice, lines } = await openInvoice(
      context,
      input.anfrage,
      input.rechnung
    );
    const ids = { submitId, invoiceId: invoice._id };
    const customer =
      invoice.content.recipient.split("\n")[0] || say("Der Kunde");
    const isDraft = invoice.release.state === "draft";

    if (input.aktion === "freigeben") {
      if (!isDraft)
        throw new ToolError("Diese Rechnung ist schon freigegeben.");
      return weighty({
        title: say("Rechnung freigeben"),
        verb: say("Freigeben"),
        lines,
        meaning: {
          what: say(
            "Die Rechnung bekommt ihre Nummer und lässt sich danach nicht mehr ändern."
          ),
          who: say(
            `Betroffen ist ${customer}; verschickt wird dabei noch nichts.`
          ),
          undo: say("Rückgängig geht das nur mit einer Stornorechnung."),
        },
        action: proposalAction("invoiceRelease", ids, {
          action: "release",
          revision: invoice.revision,
        }),
      });
    }
    if (isDraft || invoice.cancels || invoice.cancelledBy) {
      throw new ToolError(
        isDraft
          ? "Diese Rechnung ist noch ein Entwurf. Zuerst freigeben."
          : "Diese Rechnung ist storniert."
      );
    }
    if (input.aktion === "stornieren") {
      const reason = needed(
        input.grund?.trim(),
        "Frag nach dem Grund für das Storno. Er steht auf der Stornorechnung."
      );
      return weighty({
        title: say("Rechnung stornieren"),
        verb: say("Stornieren"),
        lines: [
          ...lines,
          {
            label: say("Grund"),
            value: reason,
            edit: { field: "reason", type: "text" as const, maxLength: 500 },
          },
        ],
        meaning: {
          what: say("Eine Stornorechnung hebt diese Rechnung auf."),
          who: say(`Betroffen ist ${customer}; verschickt wird dabei nichts.`),
          undo: say("Das geht nicht rückgängig, nur mit einer neuen Rechnung."),
        },
        action: proposalAction("invoiceCancel", ids, {
          action: "cancel",
          reason,
        }),
      });
    }

    const { account, mailTo } = await openAccount(
      context,
      submitId,
      invoice._id
    );
    const receiver = {
      label: say("An"),
      value: mailTo,
      edit: { field: "to", type: "text" as const, maxLength: 200 },
    };
    if (input.aktion === "mahnen") {
      const next = needed(
        account.balance.state === "overdue" ? account.next : null,
        account.balance.state === "overdue"
          ? "Die letzte Mahnung ist schon draußen."
          : "Diese Rechnung ist nicht überfällig."
      );
      const termDay = input.frist
        ? valid(parseTermDay(input.frist))
        : next.termDay;
      return weighty({
        title: say(LETTERS[next.kind]),
        verb: say("Verschicken"),
        lines: [
          ...lines,
          {
            label: say("Noch offen"),
            value: formatCents(account.balance.openCents),
          },
          ...(next.chargeCents
            ? [
                {
                  label: say("Spesen dazu"),
                  value: formatCents(next.chargeCents),
                },
              ]
            : []),
          {
            label: say("Neue Frist"),
            value: say(dayLabel(termDay)) ?? termDay,
          },
          receiver,
        ],
        meaning: {
          what: say(`Die ${LETTERS[next.kind]} geht jetzt als E-Mail hinaus.`),
          who: say(`Empfänger ist ${customer}.`),
          undo: say("Eine verschickte E-Mail lässt sich nicht zurückholen."),
        },
        action: proposalAction("invoiceReminder", ids, {
          kind: next.kind,
          to: mailTo,
          termDay,
        }),
      });
    }
    const before = account.letters.filter(({ kind }) => kind === "invoice");
    const already = before.length
      ? [
          {
            label: say("Schon verschickt"),
            value: say(
              `${before.length}-mal, zuletzt ${dayLabel(before[0].at.slice(0, 10)) ?? ""}`
            ),
          },
        ]
      : [];
    const isByHand = input.aktion === "als_verschickt_vermerken";
    return weighty({
      title: say(
        isByHand ? "Als verschickt vermerken" : "Rechnung verschicken"
      ),
      verb: say(isByHand ? "Vermerken" : "Verschicken"),
      lines: [...lines, ...already, ...(isByHand ? [] : [receiver])],
      meaning: isByHand
        ? {
            what: say("Bei der Rechnung steht danach, dass sie draußen ist."),
            who: say(`${customer} bekommt dabei nichts.`),
            undo: say("Der Vermerk bleibt im Verlauf stehen."),
          }
        : {
            what: say(
              "Die Rechnung geht jetzt mit ihrem PDF als E-Mail hinaus."
            ),
            who: say(`Empfänger ist ${customer}.`),
            undo: say("Eine verschickte E-Mail lässt sich nicht zurückholen."),
          },
      action: proposalAction("invoiceSend", ids, {
        ...(isByHand ? { isByHand: true } : { to: mailTo }),
        seen: before.length,
      }),
    });
  },
});

export const enterPayment = proposeTool({
  name: "zahlung_eintragen",
  description:
    "Karte: eine eingegangene Zahlung zu einer Rechnung, auch ein Teil. Es wird nichts überwiesen, nur vermerkt.",
  input: z.object({
    anfrage,
    rechnung,
    betrag: z
      .string()
      .max(20)
      .describe("Wie die Person ihn nennt, z. B. „1.234,50“"),
    tag: day("Tag des Eingangs"),
    notiz: z.string().max(300).optional(),
  }),
  status: "Bereitet die Zahlung vor …",
  async run(input, context: ToolContext) {
    if (!canManageOffers(context.ctx)) throw new ToolError(NO_PRICES);
    const { submitId, invoice, lines } = await openInvoice(
      context,
      input.anfrage,
      input.rechnung
    );
    const { account } = await openAccount(context, submitId, invoice._id);
    const payment = valid(
      parsePayment({ cents: input.betrag, day: input.tag, note: input.notiz })
    );
    return {
      title: say("Zahlung eintragen"),
      lines: cardLines(
        lines,
        {
          label: say("Noch offen"),
          value: formatCents(account.balance.openCents),
        },
        { label: say("Eingegangen"), value: formatCents(payment.cents) },
        { label: say("Am"), value: say(dayLabel(payment.day)) ?? payment.day },
        { label: say("Notiz"), value: payment.note }
      ),
      action: proposalAction(
        "payment",
        { submitId, invoiceId: invoice._id },
        {
          cents: input.betrag,
          day: payment.day,
          note: payment.note,
        }
      ),
    };
  },
});

export const answerIncoming = proposeTool({
  name: "eingangsrechnung_beantworten",
  description:
    "Karte zur Rechnung einer Subfirma: nachfragen, freigeben oder als bezahlt vermerken. Bezahlt wird dadurch nichts.",
  input: z.object({
    rechnung: id("Kennung aus geld_lesen (eingangsrechnungen)"),
    aktion: z.enum(["nachfragen", "freigeben", "bezahlt"]),
    text: z.string().max(1000).describe("Die Frage an die Subfirma").optional(),
    tag: day("Bei bezahlt: Tag der Zahlung").optional(),
  }),
  status: "Bereitet die Antwort vor …",
  async run({ rechnung: wanted, aktion, text, tag }, context: ToolContext) {
    const { invoices } = await readRoute(context, incomingRoute, {
      path: "incoming-invoices",
    });
    const invoice = needed(
      invoices.find((entry: any) => entry.id === wanted),
      "Diese Rechnung gibt es nicht."
    );
    if (aktion !== "nachfragen" && !canRelease(context.ctx)) {
      throw new ToolError(NO_RELEASE);
    }
    const question =
      aktion === "nachfragen"
        ? needed(text?.trim(), "Was soll die Subfirma gefragt werden?")
        : "";
    const paidOn =
      aktion === "bezahlt" ? needed(tag, "An welchem Tag wurde bezahlt?") : "";
    return weighty({
      title: say(
        {
          nachfragen: "Subfirma zur Rechnung fragen",
          freigeben: "Eingangsrechnung freigeben",
          bezahlt: "Als bezahlt vermerken",
        }[aktion]
      ),
      verb: say(
        {
          nachfragen: "Fragen",
          freigeben: "Freigeben",
          bezahlt: "Vermerken",
        }[aktion]
      ),
      lines: cardLines(
        { label: say("Von"), value: invoice.company },
        { label: say("Rechnung"), value: invoice.number },
        { label: say("Projekt"), value: invoice.project },
        { label: say("Betrag"), value: say(totalsOf(invoice)) },
        !!question && {
          label: say("Frage"),
          value: question,
          edit: { field: "text", type: "longText" as const, maxLength: 1000 },
        },
        !!paidOn && {
          label: say("Bezahlt am"),
          value: say(dayLabel(paidOn)) ?? paidOn,
        }
      ),
      meaning: {
        what: say(
          {
            nachfragen: "Die Rechnung wartet, bis die Frage beantwortet ist.",
            freigeben: "Die Rechnung gilt als geprüft und darf bezahlt werden.",
            bezahlt: "Die Rechnung ist damit erledigt. Überwiesen wird nichts.",
          }[aktion]
        ),
        who: say(`${invoice.company || say("Die Subfirma")} bekommt Bescheid.`),
        undo: say("Rückgängig geht das nicht."),
      },
      action: proposalAction(
        "incomingInvoice",
        { incomingId: invoice.id },
        aktion === "nachfragen"
          ? { action: "ask", text: question }
          : aktion === "freigeben"
            ? { action: "approve" }
            : { action: "pay", paidOn }
      ),
    });
  },
});
