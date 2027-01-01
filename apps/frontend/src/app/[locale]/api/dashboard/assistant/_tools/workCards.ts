import { z } from "zod";
import { proposalAction } from "@com.synergy/frontend-backend-dashboard/assistant/proposalRoutes";
import { dayLabel } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/shape";
import {
  proposeTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { UNITS } from "@com.synergy/frontend-backend-dashboard/material/groups";
import { servicesOfMaterial } from "@com.synergy/frontend-backend-dashboard/material/serviceMaterialStore";
import { parseListedMaterial } from "@com.synergy/frontend-backend-dashboard/material/materialStatus";
import {
  EXTRA_LIMITS,
  extraHours,
  parseExtraService,
} from "@com.synergy/frontend-backend-dashboard/orders/extraServices";
import {
  hoursLabel,
  parseWorkTime,
  personHours,
  WORK_LIMITS,
} from "@com.synergy/frontend-backend-dashboard/orders/workTime";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { NO_ORDER_RIGHT, openOrder } from "../../_order";
import { allowed, submitOf, type ToolContext } from "../_context";
import { cardLines, checked, projectLine } from "./_cards";
import { anfrage, day } from "./_inputs";
import { chosenInProject } from "./_services";

/** Hours and extra work: the office and the Monteure, like in the routes. */
const openWork = (context: ToolContext, submitId: string) =>
  allowed(
    openOrder(context.req, submitId, "extraServices", ["office", "crew"])
  );

const count = (value: number): string => value.toLocaleString("de-AT");
const kmLine = (km: number) =>
  !!km && { label: say("Kilometer"), value: say(`${count(km)} km`) };

export const addWorkTime = proposeTool({
  name: "stunden_eintragen",
  description:
    "Karte: Arbeitszeit eines Tages für eine Anfrage. Fehlen Tag, Beginn, Ende oder Zahl der Personen, frag nach allem auf einmal. Die Stunden zusammen rechnet die Karte aus.",
  input: z.object({
    anfrage,
    tag: day("Tag der Arbeit, nicht in der Zukunft"),
    von: z.string().describe("Beginn, HH:MM"),
    bis: z.string().describe("Ende, HH:MM"),
    pause_minuten: z.number().optional(),
    personen: z.number().describe("Wie viele Personen gearbeitet haben"),
    namen: z.string().optional(),
    kilometer: z.number().optional().describe("Hin und zurück zusammen"),
    notiz: z.string().optional(),
  }),
  status: "Bereitet die Stunden vor …",
  async run(input, context: ToolContext) {
    const submitId = submitOf(context, input.anfrage);
    await openWork(context, submitId);
    const time = checked(
      parseWorkTime({
        day: input.tag,
        from: input.von,
        to: input.bis,
        breakMinutes: input.pause_minuten,
        persons: input.personen,
        names: input.namen,
        km: input.kilometer,
        note: input.notiz,
      })
    );
    return {
      title: say("Stunden eintragen"),
      lines: cardLines(
        await projectLine(context, submitId),
        { label: say("Tag"), value: say(dayLabel(time.day) ?? "") },
        { label: say("Zeit"), value: say(`${time.from} bis ${time.to} Uhr`) },
        {
          label: say("Pause"),
          value: say(
            time.breakMinutes ? `${time.breakMinutes} Minuten` : "Keine"
          ),
        },
        {
          label: say("Personen"),
          value: [String(time.persons), time.names].filter(Boolean).join(": "),
        },
        { label: say("Zusammen"), value: say(hoursLabel(personHours(time))) },
        kmLine(time.km),
        !!time.note && {
          label: say("Notiz"),
          value: time.note,
          edit: { field: "note", type: "text", maxLength: WORK_LIMITS.note },
        }
      ),
      action: proposalAction("workTime", { submitId }, { ...time }),
    };
  },
});

export const addExtraService = proposeTool({
  name: "zusatzleistung_eintragen",
  description:
    "Karte: eine Zusatzleistung (Regie), also was über den Auftrag hinaus gemacht wurde. Das Büro prüft sie danach und trägt den Preis ein.",
  input: z.object({
    anfrage,
    tag: day("Tag der Arbeit, nicht in der Zukunft"),
    was: z.string().describe("Was gemacht wurde"),
    personen: z.number(),
    stunden: z.number().describe("Je Person"),
    material: z.string().optional(),
    kilometer: z.number().optional(),
    ausgefuehrt_von: z.string().optional(),
  }),
  status: "Bereitet die Zusatzleistung vor …",
  async run(input, context: ToolContext) {
    const submitId = submitOf(context, input.anfrage);
    await openWork(context, submitId);
    const service = checked(
      parseExtraService({
        day: input.tag,
        what: input.was,
        persons: input.personen,
        hours: input.stunden,
        material: input.material,
        km: input.kilometer,
        performedBy: input.ausgefuehrt_von,
      })
    );
    return {
      title: say("Zusatzleistung eintragen"),
      lines: cardLines(
        await projectLine(context, submitId),
        {
          label: say("Was"),
          value: service.what,
          edit: {
            field: "what",
            type: "longText",
            maxLength: EXTRA_LIMITS.what,
          },
        },
        { label: say("Tag"), value: say(dayLabel(service.day) ?? "") },
        {
          label: say("Personen"),
          value: [String(service.persons), service.performedBy]
            .filter(Boolean)
            .join(": "),
        },
        { label: say("Je Person"), value: say(hoursLabel(service.hours)) },
        service.persons > 1 && {
          label: say("Zusammen"),
          value: say(hoursLabel(extraHours(service))),
        },
        { label: say("Material"), value: service.material },
        kmLine(service.km)
      ),
      action: proposalAction("extraService", { submitId }, { ...service }),
    };
  },
});

export const addMaterial = proposeTool({
  name: "material_eintragen",
  description:
    "Karte: Zeilen für die Materialliste einer Anfrage, auch aus einer eingefügten Liste. Nur für das Büro. Alle Zeilen in einem Aufruf.",
  input: z.object({
    anfrage,
    zeilen: z
      .array(
        z.object({
          bezeichnung: z.string(),
          menge: z.number(),
          einheit: z.enum(Object.keys(UNITS) as [keyof typeof UNITS]).describe(
            Object.entries(UNITS)
              .map(([key, label]) => `${key} = ${label}`)
              .join(", ")
          ),
          leistung: z
            .string()
            .max(80)
            .optional()
            .describe(
              "Wofür, wenn die Anfrage mehrere Leistungen hat (material_lesen)"
            ),
        })
      )
      .min(1)
      .max(60),
  }),
  status: "Bereitet das Material vor …",
  async run(input, context: ToolContext) {
    const submitId = submitOf(context, input.anfrage);
    const gate = await allowed(
      openOrder(context.req, submitId, "materialList", ["office"])
    );
    if (!gate.mayManage) throw new ToolError(NO_ORDER_RIGHT);
    const services = input.zeilen.some(({ leistung }) => leistung)
      ? await servicesOfMaterial(submitId)
      : [];
    const serviceOf = (name: string | undefined) =>
      chosenInProject(name ? [name] : [], services)[0];
    const lines = input.zeilen.map(
      ({ bezeichnung, menge, einheit, leistung }) =>
        checked(
          parseListedMaterial({
            name: bezeichnung,
            quantity: menge,
            unit: einheit,
            source: "von Hand",
            assumed: false,
            asOf: todayInVienna(),
            service: serviceOf(leistung)?.key,
          })
        )
    );
    return {
      title: say(
        lines.length === 1
          ? "Material eintragen"
          : `${lines.length} Zeilen Material eintragen`
      ),
      lines: cardLines(
        await projectLine(context, submitId),
        lines.map(({ name, quantity, unit }, index) => ({
          label: name,
          value: [
            `${count(quantity)} ${say(UNITS[unit])}`,
            serviceOf(input.zeilen[index].leistung)?.name,
          ]
            .filter(Boolean)
            .join(", "),
        }))
      ),
      action: proposalAction(
        "materialLines",
        { submitId },
        {
          lines: lines.map(({ name, quantity, unit, service }) => ({
            name,
            quantity,
            unit,
            ...(service ? { service } : {}),
          })),
        }
      ),
    };
  },
});
