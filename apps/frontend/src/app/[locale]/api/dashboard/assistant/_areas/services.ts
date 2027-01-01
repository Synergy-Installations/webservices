import { z } from "zod";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { parseFormName } from "@com.synergy/frontend-backend-dashboard/forms/formView";
import type { ProjectServicesView } from "@com.synergy/frontend-backend-dashboard/services/projectView";
import type { ServiceSummary } from "@com.synergy/frontend-backend-dashboard/services/summary";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { GET as formsRoute } from "../../questionnaires/route";
import { GET as servicesRoute } from "../../services/route";
import { GET as projectServicesRoute } from "../../submits/[id]/services/route";
import { readRoute, submitOf, type ToolContext } from "../_context";
import { cardLines, projectLine } from "../_tools/_cards";
import { anfrage } from "../_tools/_inputs";
import { valid } from "./_area";

/** „Wärmepumpe“ or its key, as Claude heard it. */
const names = z.array(z.string().max(80)).max(30);

/** The services behind these names, or which ones there are. */
export function chosenFrom<T extends { key: string; name: string }>(
  wanted: readonly string[],
  services: readonly T[]
): T[] {
  const plain = (text: string) => text.trim().toLowerCase();
  return wanted.map((name) => {
    const found = services.find(
      (service) =>
        service.key === name.trim() || plain(service.name) === plain(name)
    );
    if (found) return found;
    throw new ToolError(
      services.length
        ? `Die Leistung „${name}“ gibt es nicht. Es gibt: ${services
            .map((service) => service.name)
            .join(", ")}.`
        : "Es ist keine Leistung eingeschaltet."
    );
  });
}

/** What the company offers now; refuses whoever does not choose services. */
export const offeredServices = async (
  context: ToolContext
): Promise<ServiceSummary[]> =>
  (
    await readRoute<ServiceSummary[]>(context, servicesRoute, {
      path: "services",
    })
  ).filter(({ isOn }) => isOn);

export const chooseServices = proposeTool({
  name: "leistungen_zuordnen",
  description:
    "Karte: festlegen, um welche Leistungen es bei einer Anfrage geht (Photovoltaik, Wärmepumpe …), eine dazunehmen oder wegnehmen. Die Schritte, die dafür noch fehlen, kommen mit; vorhandene Schritte bleiben immer.",
  input: z.object({
    anfrage,
    dazu: names.describe("Namen der Leistungen, die dazukommen").optional(),
    weg: names.describe("Namen der Leistungen, die wegfallen").optional(),
    ohne_schritte: z
      .boolean()
      .describe("Nur zuordnen, keine Schritte anlegen")
      .optional(),
  }),
  status: "Sieht bei den Leistungen nach …",
  async run(
    { anfrage: named, dazu, weg, ohne_schritte },
    context: ToolContext
  ) {
    const submitId = submitOf(context, named);
    const read = (keys: readonly string[]) =>
      readRoute<ProjectServicesView>(context, projectServicesRoute, {
        path: `submits/${submitId}/services`,
        params: { id: submitId },
        query: { keys: keys.join(",") || undefined },
      });
    const { services, choices, mayChange } = await read([]);
    if (!mayChange) {
      throw new ToolError(
        "Leistungen ändern dürfen nur Admins und wer Projekte anlegen darf."
      );
    }
    const before = services.map(({ key }) => key);
    const gone = chosenFrom(weg ?? [], services).map(({ key }) => key);
    const added = chosenFrom(dazu ?? [], choices).map(({ key }) => key);
    const keys = Array.from(new Set([...before, ...added])).filter(
      (key) => !gone.includes(key)
    );
    const isSame =
      keys.length === before.length &&
      keys.every((key) => before.includes(key));
    if (isSame) throw new ToolError("Das ist schon so zugeordnet.");
    const steps =
      ohne_schritte || !added.length
        ? []
        : (await read(keys)).steps.filter(
            (step) =>
              step.proposed &&
              (!step.services.length ||
                step.services.some((key) => added.includes(key)))
          );
    const all = [...choices, ...services];
    const nameOf = (key: string) =>
      all.find((service) => service.key === key)?.name ?? key;
    return {
      title: say("Leistungen der Anfrage"),
      lines: cardLines(
        await projectLine(context, submitId),
        {
          label: say("Leistungen"),
          value: keys.map(nameOf).join(", ") || say("Keine"),
        },
        !!steps.length && {
          label: say("Neue Schritte"),
          value: steps.map(({ title }) => title).join(", "),
        }
      ),
      action: proposalAction(
        "submitServices",
        { submitId },
        { keys, stepKeys: steps.map(({ key }) => key) }
      ),
    };
  },
});

export const combineQuestionnaires = proposeTool({
  name: "gemeinsamen_fragebogen_anlegen",
  description:
    "Karte: einen Fragebogen für eine oder mehrere Leistungen der Firma anlegen. Bei mehreren fragt er zuerst „Was brauchen Sie?“ und danach nur, was dazu gehört. Er ist ein Entwurf; niemand außerhalb sieht ihn, bis er veröffentlicht wird.",
  input: z.object({
    name: z.string().max(80).describe("Nur für die Firma sichtbar"),
    leistungen: names.min(1).describe("Namen der Leistungen"),
  }),
  status: "Stellt den Fragebogen zusammen …",
  async run({ name, leistungen }, context: ToolContext) {
    // Refuses whoever may not build questionnaires.
    await readRoute(context, formsRoute, { path: "questionnaires" });
    const services = chosenFrom(
      leistungen,
      await readRoute<ServiceSummary[]>(context, servicesRoute, {
        path: "services",
      })
    );
    const checkedName = valid(parseFormName(name));
    return {
      title: say("Fragebogen anlegen"),
      lines: [
        {
          label: say("Name"),
          value: checkedName,
          edit: { field: "name", type: "text" as const, maxLength: 80 },
        },
        {
          label: say("Leistungen"),
          value: services.map((service) => service.name).join(", "),
        },
        {
          label: say("Sichtbar"),
          value: say("Erst, wenn Sie ihn veröffentlichen"),
        },
      ],
      action: proposalAction(
        "formForServices",
        {},
        {
          name: checkedName,
          keys: Array.from(new Set(services.map(({ key }) => key))),
        }
      ),
    };
  },
});
