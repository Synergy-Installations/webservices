import { z } from "zod";
import { answersText } from "@com.synergy/frontend-backend-dashboard/documents/answersText";
import { submitHeading } from "@com.synergy/frontend-backend-dashboard/invitations";
import { manualEntryOf } from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import { extractSubmitFields } from "@com.synergy/frontend-backend-dashboard/montageSubmitFields";
import {
  SUBMIT_SOURCE_LABELS,
  submitSourceOf,
} from "@com.synergy/frontend-backend-dashboard/submitSources";
import { servicesOf } from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import type { MeasureLine } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { search } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/search";
import {
  compact,
  linkTo,
  momentLabel,
  shorten,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import { readTool } from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import type { UnreadBySubmit } from "@com.synergy/frontend-backend-dashboard/messages/unread";
import { GET as unreadRoute } from "../../messages/unread/route";
import { GET as submitRoute } from "../../submits/[id]/route";
import { GET as submitsRoute } from "../../submits/route";
import { ifAllowed, readRoute, submitOf, type ToolContext } from "../_context";
import { withoutSilentCompanies } from "../_elsewhere";
import { anfrage } from "./_inputs";
import { appointmentOf } from "./appointments";
import { stepsOf } from "./steps";

const MAX_FOUND = 15;
const MAX_ANSWERS = 6_000;

const readSubmits = async (context: ToolContext) =>
  withoutSilentCompanies(
    await readRoute<any[]>(context, submitsRoute, { path: "submits" })
  );

const readUnread = (context: ToolContext) =>
  ifAllowed(
    readRoute<UnreadBySubmit>(context, unreadRoute, { path: "messages/unread" })
  );

const unreadIn = (unread: UnreadBySubmit | null, submitId: string): number => {
  const counts = unread?.[submitId];
  return counts ? counts.chats + counts.steps : 0;
};

/** The Anfragen this person sees in the list, newest first. */
export async function searchSubmits(context: ToolContext, query: string) {
  const submits = await readSubmits(context);
  return search(
    [...submits]
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((submit) => {
        const { address, components } = extractSubmitFields(submit);
        const name = submitHeading(submit);
        const step: string = submit.currentStep?.title ?? "";
        return {
          submitId: String(submit._id),
          name,
          text: [
            address,
            step,
            ...components,
            ...servicesOf(submit).map((service) => service.name),
          ].join(" "),
          address,
          step,
          createdAt: submit.createdAt,
          /** Only if it belongs to another one. */
          company: submit.company?.name as string | undefined,
        };
      }),
    query
  );
}

export const findSubmits = readTool({
  name: "anfragen_suchen",
  description:
    "Sucht Anfragen (Projekte) nach Name, Titel, Adresse, Stand oder Leistung. Ohne Suchwort kommen die neuesten. Benutze es, sobald eine andere als die offene Anfrage gemeint ist oder keine offen ist. Findet es mehrere, frag, welche gemeint ist.",
  input: z.object({
    suche: z
      .string()
      .max(200)
      .optional()
      .describe("Nur die Suchwörter: „Berger Wien“"),
  }),
  status: "Sucht Anfragen …",
  async run({ suche }, context: ToolContext) {
    const [{ found, isExact }, unread] = await Promise.all([
      searchSubmits(context, suche ?? ""),
      readUnread(context),
    ]);
    return {
      data: compact({
        gefunden: found.length,
        hinweis:
          !isExact && found.length
            ? "Keine Anfrage passt ganz. Das hier ist ähnlich."
            : found.length > MAX_FOUND
              ? `Nur die ersten ${MAX_FOUND}. Such genauer.`
              : null,
        anfragen: found.slice(0, MAX_FOUND).map((entry) => ({
          anfrage: entry.submitId,
          name: entry.name,
          firma: entry.company,
          stand: entry.step,
          adresse: entry.address,
          eingegangen: momentLabel(entry.createdAt),
          ungeleseneNachrichten: unreadIn(unread, entry.submitId) || null,
          link: linkTo.submit(entry.submitId),
        })),
      }),
    };
  },
});

export const submitOverview = readTool({
  name: "projekt_ueberblick",
  description:
    "Alles Wichtige einer Anfrage auf einmal: Name, Adresse, Angaben aus dem Fragebogen, aktueller Schritt mit offenen Aufgaben, die nächsten Schritte, Termin, ungelesene Nachrichten. Der beste Anfang für „Was ist als Nächstes zu tun?“ und „Wie steht es?“.",
  input: z.object({ anfrage }),
  status: "Liest das Projekt …",
  async run({ anfrage: named }, context: ToolContext) {
    const submitId = submitOf(context, named);
    const [submit, steps, appointment, unread, hasServices] = await Promise.all(
      [
        readRoute<any>(context, submitRoute, {
          path: `submits/${submitId}`,
          params: { id: submitId },
        }),
        ifAllowed(stepsOf(context, submitId)),
        ifAllowed(appointmentOf(context, submitId)),
        readUnread(context),
        isFeatureOn("services"),
      ]
    );
    const fields = extractSubmitFields(submit);
    const at = (steps ?? []).findIndex(({ stand }) => stand === "aktuell");
    return {
      data: compact({
        anfrage: submitId,
        name: submitHeading(submit),
        link: linkTo.submit(submitId),
        eingegangen: momentLabel(submit.createdAt),
        ueber: SUBMIT_SOURCE_LABELS[submitSourceOf(submit)],
        adresse: fields.address,
        kWp: fields.kWp || null,
        // What somebody chose, e.g. „Wärmepumpe“, with its „Kennzahl“.
        worumEsGeht: hasServices
          ? servicesOf(submit).map(({ name }) => name)
          : [],
        kennzahlen: (submit.measures as MeasureLine[] | undefined)?.map(
          ({ label, text }) => `${label}: ${text}`
        ),
        leistungen: fields.components,
        angaben: shorten(answersText(submit.data), MAX_ANSWERS),
        // The office wrote it for itself.
        notizDesBueros:
          context.role === "customer" ? null : manualEntryOf(submit)?.note,
        stand: submit.currentStep?.title ?? "Noch kein Schritt begonnen",
        aktuellerSchritt: at >= 0 ? steps?.[at] : null,
        naechsteSchritte: steps
          ?.slice(at + 1, at + 4)
          .map(({ schritt, titel, faellig, zustaendig, link }) => ({
            schritt,
            titel,
            faellig,
            zustaendig,
            link,
          })),
        schritteErledigt: steps && `${Math.max(at, 0)} von ${steps.length}`,
        termin: appointment ?? "Noch kein Termin",
        ungeleseneNachrichten: unreadIn(unread, submitId) || null,
      }),
    };
  },
});
