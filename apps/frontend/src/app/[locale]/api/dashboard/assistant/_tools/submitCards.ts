import { z } from "zod";
import {
  canCreateProjects,
  canEditManualEntry,
} from "@com.synergy/frontend-backend-dashboard/access";
import { linkTo } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import type { LineEdit } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { contactDataOf } from "@com.synergy/frontend-backend-dashboard/assistant/redact";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import {
  firstManualSubmitError,
  isPhoneNumber,
  MANUAL_SERVICE_OPTIONS,
  MANUAL_SOURCE_LABELS,
  MANUAL_SUBMIT_LIMITS,
  MANUAL_SUBMIT_SOURCES,
  manualEntryOf,
  type ManualSubmitInput,
  NO_CREATE_RIGHT,
  parseManualSubmitInput,
} from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { offeredServices } from "../_areas/services";
import { chosenFrom } from "./_services";
import { projectOf, type ToolContext } from "../_context";
import { cardLines, projectLine } from "./_cards";
import { anfrage } from "./_inputs";

const details = {
  vorname: z.string().optional(),
  nachname: z.string().optional(),
  adresse: z.string().optional(),
  leistungen: z
    .array(z.enum(MANUAL_SERVICE_OPTIONS))
    .optional()
    .describe("Nur was wirklich genannt ist"),
  notiz: z.string().optional(),
};

/** The checked form, or what is wrong with it as a sentence. */
function parsed(body: Record<string, unknown>): ManualSubmitInput {
  const result = parseManualSubmitInput(body);
  if ("errors" in result) {
    throw new ToolError(firstManualSubmitError(result.errors));
  }
  return result.value;
}

const text = (
  field: keyof typeof MANUAL_SUBMIT_LIMITS | "firstName" | "lastName"
) =>
  ({
    field,
    type: field === "note" || field === "address" ? "longText" : "text",
    maxLength:
      MANUAL_SUBMIT_LIMITS[
        field === "firstName" || field === "lastName" ? "name" : field
      ],
  }) satisfies LineEdit;

export const changeDetails = proposeTool({
  name: "angaben_ergaenzen",
  description:
    "Karte: Name, Adresse, Leistungen oder Notiz einer Anfrage ergänzen, die das Büro aufgenommen hat. Eine Telefonnummer trägst du mit `telefon_aus_frage` ein, wenn die Person sie gerade geschrieben hat; du selbst siehst sie nicht. Leistungen werden ganz ersetzt, eine Notiz wird angehängt.",
  input: z.object({
    anfrage,
    ...details,
    telefon_aus_frage: z.boolean().optional(),
  }),
  status: "Bereitet die Angaben vor …",
  async run(input, context: ToolContext) {
    const gate = await projectOf(context, input.anfrage);
    const { submitId, ctx, submit, role } = gate;
    if (!canEditManualEntry(ctx, submit, role === "customer")) {
      throw new ToolError(
        "Diese Angaben ändert das Büro. Schlag eine Nachricht vor."
      );
    }
    const stored = manualEntryOf(
      await Submit.findById(submitId, "manual").lean()
    );
    if (!stored) {
      throw new ToolError(
        `Diese Anfrage kam über die Website. Ihre Angaben ändert man auf der Seite ${linkTo.submit(submitId, "angaben")}.`
      );
    }
    const phone = input.telefon_aus_frage
      ? contactDataOf(context.question).phones.find(isPhoneNumber)
      : undefined;
    if (input.telefon_aus_frage && !phone) {
      throw new ToolError("In der Nachricht steht keine Telefonnummer.");
    }
    const changes = {
      ...(input.vorname && { firstName: input.vorname }),
      ...(input.nachname && { lastName: input.nachname }),
      ...(phone && { phone }),
      ...(input.adresse && { address: input.adresse }),
      ...(input.leistungen && { services: input.leistungen }),
      ...(input.notiz && {
        note: [stored.note, input.notiz].filter(Boolean).join("\n"),
      }),
    };
    if (!Object.keys(changes).length) {
      throw new ToolError("Sag, was ergänzt werden soll.");
    }
    const next = parsed({ ...stored, ...changes, title: "-" });
    const body = Object.fromEntries(
      (Object.keys(changes) as (keyof typeof changes)[]).map((field) => [
        field,
        next[field],
      ])
    );
    return {
      title: say("Angaben ergänzen"),
      lines: cardLines(
        await projectLine(context, submitId),
        !!input.vorname && {
          label: say("Vorname"),
          value: next.firstName,
          edit: text("firstName"),
        },
        !!input.nachname && {
          label: say("Nachname"),
          value: next.lastName,
          edit: text("lastName"),
        },
        !!phone && {
          label: say("Telefon"),
          value: next.phone,
          edit: text("phone"),
        },
        !!input.adresse && {
          label: say("Adresse"),
          value: next.address,
          edit: text("address"),
        },
        !!input.leistungen && {
          label: say("Leistungen"),
          value: next.services.join(", ") || say("Keine"),
        },
        !!input.notiz && {
          label: say("Notiz"),
          value: next.note,
          edit: text("note"),
        }
      ),
      action: proposalAction("submitDetails", { submitId }, body),
    };
  },
});

export const createProject = proposeTool({
  name: "anfrage_anlegen",
  description:
    "Karte: eine neue Anfrage aus dem, was die Person erzählt oder eingefügt hat (WhatsApp, E-Mail, Telefonat). Nur für das Büro. Sieh vorher mit anfragen_suchen nach, ob es sie schon gibt. Telefonnummer und E-Mail-Adresse trägt die Anwendung aus der letzten Nachricht selbst ein; du siehst sie nicht. Der Kunde bekommt keine E-Mail.",
  input: z.object({
    ...details,
    projektname: z
      .string()
      .optional()
      .describe("Nur wenn einer genannt ist oder kein Name bekannt ist"),
    worum_geht_es: z
      .array(z.string().max(80))
      .max(10)
      .optional()
      .describe(
        "Namen der Leistungen, nur wenn die Firma die Funktion „Leistungen“ verwendet (Photovoltaik, Wärmepumpe …)"
      ),
    herkunft: z
      .enum(MANUAL_SUBMIT_SOURCES)
      .describe(
        MANUAL_SUBMIT_SOURCES.map(
          (source) => `${source} = ${MANUAL_SOURCE_LABELS[source]}`
        ).join(", ")
      ),
  }),
  status: "Bereitet die Anfrage vor …",
  async run(input, context: ToolContext) {
    if (!canCreateProjects(context.ctx)) throw new ToolError(NO_CREATE_RIGHT);
    const chosen = input.worum_geht_es?.length
      ? chosenFrom(input.worum_geht_es, await offeredServices(context))
      : [];
    const { phones, emails } = contactDataOf(context.question);
    const next = parsed({
      title: input.projektname,
      firstName: input.vorname,
      lastName: input.nachname,
      email: emails[0],
      phone: phones.find(isPhoneNumber),
      address: input.adresse,
      services: input.leistungen,
      note: input.notiz,
      source: input.herkunft,
    });
    const { title, firstName, lastName, email, phone, address, note } = next;
    return {
      title: say("Neue Anfrage anlegen"),
      lines: cardLines(
        !!title && {
          label: say("Projektname"),
          value: title,
          edit: text("title"),
        },
        { label: say("Vorname"), value: firstName, edit: text("firstName") },
        { label: say("Nachname"), value: lastName, edit: text("lastName") },
        // Also when empty: the person may have it at hand.
        { label: say("Telefon"), value: phone, edit: text("phone") },
        { label: say("E-Mail"), value: email, edit: text("email") },
        { label: say("Adresse"), value: address, edit: text("address") },
        {
          label: say("Worum geht es?"),
          value: chosen.map((service) => service.name).join(", "),
        },
        { label: say("Leistungen"), value: next.services.join(", ") },
        !!note && { label: say("Notiz"), value: note, edit: text("note") },
        {
          label: say("Kam über"),
          value: next.source,
          edit: {
            field: "source",
            type: "choice",
            options: MANUAL_SUBMIT_SOURCES.map((source) => ({
              value: source,
              label: say(MANUAL_SOURCE_LABELS[source]),
            })),
          },
        },
        {
          label: say("Kunde"),
          value: say(
            "Bekommt keine E-Mail. Mit seiner E-Mail-Adresse sieht er die Anfrage, sobald er sich anmeldet."
          ),
        }
      ),
      action: proposalAction(
        "newSubmit",
        {},
        {
          title,
          firstName,
          lastName,
          email,
          phone,
          address,
          services: next.services,
          note,
          source: next.source,
          ...(chosen.length
            ? { serviceKeys: chosen.map(({ key }) => key) }
            : {}),
        }
      ),
    };
  },
});
