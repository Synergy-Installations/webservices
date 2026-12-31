import { z } from "zod";
import { canManageContacts } from "@com.synergy/frontend-backend-dashboard/access";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import { contactDataOf } from "@com.synergy/frontend-backend-dashboard/assistant/redact";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  type ContactData,
  contactName,
  EMPTY_CONTACT,
  parseContact,
} from "@com.synergy/frontend-backend-dashboard/daily/contacts";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as contactRoute } from "../../contacts/[contactId]/route";
import { GET as duplicatesRoute } from "../../contacts/duplicates/route";
import { GET as contactsRoute } from "../../contacts/route";
import { readRoute, type ToolContext } from "../_context";
import { cardLines } from "../_tools/_cards";
import { id } from "../_tools/_inputs";
import { needed, readingTool, valid, weighty } from "./_area";

export const readContacts = readingTool({
  name: "kontakte_lesen",
  text: "Die Kontakte des Büros: Personen und Firmen mit ihren Projekten. Telefonnummern und E-Mail-Adressen bekommst du nicht; die Seite /dashboard/kontakte/<Kennung> zeigt sie.",
  status: "Liest Kontakte …",
  uses: ["kennung", "suche", "seite"],
  readings: {
    liste: {
      text: "Kontakte, mit `suche` nur passende (Name, Ort, Schlagwort)",
      route: contactsRoute,
      at: ({ suche, seite }) => ({
        path: "contacts",
        query: { q: suche, after: seite },
      }),
      pick: ({ pending: _, next, ...page }) => ({ ...page, weiter: next }),
    },
    einer: {
      text: "ein Kontakt mit Projekten, Angeboten, Rechnungen, Nachrichten und eigenen Feldern, mit `kennung`",
      route: contactRoute,
      at: ({ kennung }) => {
        const contactId = needed(kennung, "Nenn die Kennung des Kontakts.");
        return { path: `contacts/${contactId}`, params: { contactId } };
      },
    },
    doppelte: {
      text: "Kontakte, die dieselbe Person sein könnten",
      route: duplicatesRoute,
      at: () => ({ path: "contacts/duplicates" }),
    },
  },
});

interface StoredContact {
  _id: string;
  contact: ContactData;
  mayChange: boolean;
  mayDelete: boolean;
}

/** The contact itself, with the numbers and addresses Claude does not get. */
export const openContact = (
  context: ToolContext,
  contactId: string
): Promise<StoredContact> =>
  readRoute<StoredContact>(context, contactRoute, {
    path: `contacts/${contactId}`,
    params: { contactId },
  });

const NO_RIGHT = "Kontakte ändern darf diese Person nicht.";

export const saveContact = proposeTool({
  name: "kontakt_speichern",
  description:
    "Karte: einen Kontakt anlegen oder ändern. Zum Ändern `kontakt` und nur, was anders wird. Telefonnummer und E-Mail-Adresse nimmt das Programm selbst aus der Frage, wenn sie dort stehen; du siehst sie nicht. Eine Notiz wird angehängt, Schlagwörter kommen dazu.",
  input: z.object({
    kontakt: id("Kennung des Kontakts, um ihn zu ändern").optional(),
    vorname: z.string().max(120).optional(),
    nachname: z.string().max(120).optional(),
    firma: z.string().max(120).optional(),
    adresse: z.string().max(300).optional(),
    notiz: z.string().max(4000).optional(),
    schlagwoerter: z.array(z.string().max(40)).max(10).optional(),
  }),
  status: "Bereitet den Kontakt vor …",
  async run(input, context: ToolContext) {
    const stored = input.kontakt
      ? await openContact(context, input.kontakt)
      : null;
    if (!canManageContacts(context.ctx)) throw new ToolError(NO_RIGHT);
    const before = stored?.contact ?? EMPTY_CONTACT;
    const written = contactDataOf(context.question);
    const added = <T>(list: readonly T[], more: readonly T[]) =>
      Array.from(new Set([...list, ...more]));
    const next: ContactData = {
      ...before,
      kind: stored || !input.firma || input.nachname ? before.kind : "company",
      firstName: input.vorname ?? before.firstName,
      lastName: input.nachname ?? before.lastName,
      companyName: input.firma ?? before.companyName,
      emails: added(before.emails, written.emails),
      phones: added(before.phones, written.phones),
      addresses: input.adresse
        ? [
            ...before.addresses.filter(({ text }) => text !== input.adresse),
            { label: "", text: input.adresse },
          ]
        : before.addresses,
      note: [before.note, input.notiz].filter(Boolean).join("\n"),
      tags: added(before.tags, input.schlagwoerter ?? []),
    };
    const contact = valid(parseContact(next));
    const changed = <K extends keyof ContactData>(key: K) =>
      JSON.stringify(contact[key]) !== JSON.stringify(before[key]);
    const lines = cardLines(
      { label: say("Kontakt"), value: contactName(contact) },
      changed("companyName") && {
        label: say("Firma"),
        value: contact.companyName,
      },
      changed("phones") && {
        label: say("Telefon"),
        value: contact.phones.join("\n"),
      },
      changed("emails") && {
        label: say("E-Mail"),
        value: contact.emails.join("\n"),
      },
      changed("addresses") && {
        label: say("Adressen"),
        value: contact.addresses.map(({ text }) => text).join("\n\n"),
      },
      changed("tags") && {
        label: say("Schlagwörter"),
        value: contact.tags.join(", "),
      },
      changed("note") && { label: say("Notiz"), value: contact.note }
    );
    if (
      stored &&
      !(Object.keys(contact) as (keyof ContactData)[]).some(changed)
    ) {
      throw new ToolError("Daran wäre nichts anders.");
    }
    return {
      title: say(stored ? "Kontakt ändern" : "Kontakt anlegen"),
      lines,
      action: stored
        ? proposalAction(
            "contactChange",
            { contactId: stored._id },
            { ...contact }
          )
        : proposalAction("contactNew", {}, { ...contact }),
    };
  },
});

export const joinContacts = proposeTool({
  name: "kontakte_zusammenfuehren",
  description:
    "Karte: zwei oder mehr Kontakte derselben Person zu einem machen. Nur wenn die Person das will oder kontakte_lesen (doppelte) sie nennt.",
  input: z.object({
    bleibt: id("Kennung des Kontakts, der bleibt"),
    dazu: z.array(id("Kennung")).min(1).max(5),
  }),
  status: "Bereitet das Zusammenführen vor …",
  async run({ bleibt, dazu }, context: ToolContext) {
    const others = Array.from(new Set(dazu)).filter((key) => key !== bleibt);
    if (!others.length) throw new ToolError("Nenn zwei verschiedene Kontakte.");
    const [kept, ...gone] = await Promise.all(
      [bleibt, ...others].map((key) => openContact(context, key))
    );
    if (!kept.mayChange) throw new ToolError(NO_RIGHT);
    return weighty({
      title: say("Kontakte zusammenführen"),
      verb: say("Zusammenführen"),
      lines: [
        { label: say("Bleibt"), value: contactName(kept.contact) },
        {
          label: say("Geht darin auf"),
          value: gone.map(({ contact }) => contactName(contact)).join("\n"),
        },
      ],
      meaning: {
        what: say(
          "Nummern, Adressen und Projekte stehen danach bei einem Kontakt."
        ),
        who: say("Das sehen alle im Büro; die Person selbst merkt nichts."),
        undo: say("Auf der Seite des Kontakts können Sie sie wieder trennen."),
      },
      action: proposalAction(
        "contactsTogether",
        { contactId: kept._id },
        { others }
      ),
    });
  },
});
