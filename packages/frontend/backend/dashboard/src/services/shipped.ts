/**
 * The services that come along: a start for every company, to be checked and
 * changed („Entwurf, bitte prüfen“). Plausible for Austria, neutral, without
 * prices. Pure.
 */
import type { ValueCondition } from "../builder/valueConditions";
import type { FormIcon } from "../forms/icons";
import { isObject } from "../platform/inputs";
import { STEP_TITLES } from "../templates/stepTemplates";
import { tradeKey } from "./capabilities";
import {
  emptyService,
  type PhaseText,
  readServices,
  type RequiredFrom,
  type RequirementKind,
  type Service,
  type ServiceMeasure,
  type ServiceRequirement,
  type ServiceSetup,
} from "./definition";

interface Needed {
  hint?: string;
  optional?: true;
  from?: RequiredFrom;
  phase?: number;
  step?: string;
  when?: ValueCondition;
}

const need = (
  kind: RequirementKind,
  id: string,
  title: string,
  {
    hint = "",
    optional,
    from = "customer",
    phase = 0,
    step = "",
    when,
  }: Needed = {}
): ServiceRequirement => ({
  id,
  kind,
  title,
  hint,
  picture: "",
  isRequired: !optional,
  from,
  phase,
  step,
  when: when ?? null,
});

/** What nearly every job on electricity needs. */
const METER_CUPBOARD = need("photo", "zaehlerkasten", "Zählerkasten, offen", {
  hint: "Tür offen, gerade von vorne. Zähler und alle Sicherungen sind gut zu lesen.",
});
const NETWORK_ANSWER = need(
  "document",
  "netzbetreiber",
  "Antwort des Netzbetreibers",
  {
    from: "office",
    phase: 2,
  }
);
const INSPECTION = (phase = 3) =>
  need("document", "pruefbefund", "Prüfbefund", { from: "crew", phase });

const texts = (
  lines: readonly (readonly [meaning: string, customer?: string])[]
): PhaseText[] =>
  lines.map(([meaning, customer]) => ({ meaning, customer: customer ?? "" }));

interface Shipped {
  name: string;
  description: string;
  icon: FormIcon;
  requirements: ServiceRequirement[];
  measure: ServiceMeasure;
  /** Base hours, hours per unit, people. */
  duration: [number, number, number];
  capabilities?: string[];
  phaseTexts?: PhaseText[];
  /** Has a Vorlage of its own in shippedTemplates.ts. */
  hasTemplate: boolean;
}

const SHIPPED = {
  pv: {
    name: "Photovoltaik",
    description: "Strom vom eigenen Dach.",
    icon: "sonne",
    // Like before: the standard Vorlage, the calendar and its own rules.
    hasTemplate: false,
    measure: { label: "Leistung", unit: "kWp", from: "core", key: "kwp" },
    duration: [0, 0, 2],
    requirements: [
      need("photo", "dach", "Dach von außen", {
        hint: "Die ganze Dachfläche, von der Straße oder aus dem Garten. Am besten bei Tageslicht und nicht gegen die Sonne.",
      }),
      METER_CUPBOARD,
      need("photo", "kabelweg", "Weg vom Dach zum Zählerkasten", {
        hint: "Zum Beispiel ein Schacht, ein alter Kamin oder die Außenwand.",
        optional: true,
      }),
      need("document", "plan", "Plan des Hauses", {
        hint: "Grundriss oder Einreichplan, auch als Foto.",
        optional: true,
        phase: 1,
      }),
      need("document", "stromrechnung", "Letzte Stromrechnung", {
        hint: "Alle Seiten. Die Nummer des Zählpunkts muss zu lesen sein.",
        phase: 1,
      }),
      NETWORK_ANSWER,
      need("photo", "unterkonstruktion", "Unterkonstruktion", {
        hint: "Befestigung und Abdichtung, bevor die Paneele darauf liegen.",
        from: "crew",
        phase: 3,
        step: STEP_TITLES.montage,
      }),
      need("photo", "anlage-fertig", "Fertige Anlage", {
        hint: "Das ganze Dach mit allen Paneelen.",
        from: "crew",
        phase: 3,
        step: STEP_TITLES.montage,
      }),
    ],
  },
  speicher: {
    name: "Stromspeicher",
    description: "Solarstrom für den Abend und die Nacht.",
    icon: "batterie",
    hasTemplate: true,
    measure: { label: "Größe", unit: "kWh", from: "answer", key: "groesse" },
    duration: [6, 0, 2],
    capabilities: [tradeKey("elektroinstallation")],
    phaseTexts: texts([
      ["Wir sehen uns Ihre Anlage und Ihren Verbrauch an."],
      ["Wir wählen die passende Größe und schreiben das Angebot."],
      ["Wir melden den Speicher an und bestellen ihn."],
      [
        "Wir montieren den Speicher und stellen ihn ein.",
        "Bitte halten Sie den Platz für den Speicher frei.",
      ],
      ["Der Speicher läuft. Sie bekommen die Unterlagen und die Rechnung."],
    ]),
    requirements: [
      need("photo", "wechselrichter", "Wechselrichter mit Typenschild", {
        hint: "Einmal das ganze Gerät, einmal das Schild von nahe.",
        when: {
          from: "answer",
          key: "pv-da",
          op: "is",
          value: true,
          words: "„Haben Sie schon eine PV-Anlage?“ ist Ja",
        },
      }),
      METER_CUPBOARD,
      need("photo", "aufstellort", "Platz für den Speicher", {
        hint: "Den ganzen Platz mit Boden und Wand, am besten mit einem Meterstab daneben.",
      }),
      NETWORK_ANSWER,
      need("photo", "typenschild", "Typenschild des Speichers", {
        from: "crew",
        phase: 3,
        step: "Speicher montieren",
      }),
      INSPECTION(),
    ],
  },
  waermepumpe: {
    name: "Wärmepumpe",
    description: "Heizen und Warmwasser mit Wärme aus der Umgebung.",
    icon: "waermepumpe",
    hasTemplate: true,
    measure: { label: "Heizlast", unit: "kW", from: "answer", key: "heizlast" },
    duration: [24, 1, 2],
    capabilities: [
      tradeKey("hydraulik"),
      tradeKey("kaeltetechnik"),
      tradeKey("elektroinstallation"),
    ],
    phaseTexts: texts([
      ["Wir sehen uns Ihre Angaben zum Haus und zur Heizung an."],
      ["Wir rechnen Ihr Haus durch und schreiben das Angebot."],
      ["Wir planen die Heizung im Detail und bestellen die Geräte."],
      [
        "Wir bauen die Wärmepumpe ein und stellen sie ein.",
        "Bitte sorgen Sie dafür, dass der Heizraum zugänglich ist.",
      ],
      ["Die Heizung läuft. Sie bekommen die Unterlagen und die Rechnung."],
    ]),
    requirements: [
      need("photo", "heizraum", "Heizraum", {
        hint: "Aus der Tür in den Raum, damit man sieht, wie viel Platz ist. Dazu die Heizung von vorne.",
      }),
      need("photo", "aussengeraet", "Platz für das Außengerät", {
        hint: "Mit etwas Abstand, damit man Haus, Boden und die Nachbarn sieht.",
      }),
      METER_CUPBOARD,
      need("photo", "heizkoerper", "Ein typischer Heizkörper", {
        hint: "Von vorne, mit dem Ventil.",
        optional: true,
        phase: 1,
      }),
      need("document", "energieausweis", "Energieausweis", {
        hint: "Wenn es einen gibt. Ein Foto jeder Seite reicht.",
        optional: true,
        phase: 1,
      }),
      need("document", "heizkosten", "Letzte Heizkostenabrechnung", {
        hint: "Der Verbrauch im Jahr muss zu lesen sein.",
        phase: 1,
        when: {
          from: "answer",
          key: "gebaeude",
          op: "isNot",
          value: "neubau",
          words: "„Worum geht es?“ ist nicht Neubau",
        },
      }),
      need("document", "heizlast", "Berechnung der Heizlast", {
        from: "office",
        phase: 1,
        step: "Heizlast berechnen",
      }),
      NETWORK_ANSWER,
      need("photo", "aussengeraet-fertig", "Außengerät nach der Montage", {
        from: "crew",
        phase: 3,
        step: "Wärmepumpe montieren",
      }),
      need("document", "inbetriebnahme", "Protokoll der Inbetriebnahme", {
        from: "crew",
        phase: 3,
        step: STEP_TITLES.inbetriebnahme,
      }),
    ],
  },
  wallbox: {
    name: "Wallbox",
    description: "Das Auto zu Hause laden.",
    icon: "auto",
    hasTemplate: true,
    measure: { label: "Anzahl", unit: "Stück", from: "answer", key: "anzahl" },
    duration: [2, 4, 1],
    capabilities: [tradeKey("elektroinstallation")],
    phaseTexts: texts([
      ["Wir sehen uns Ihre Angaben und Fotos an."],
      ["Wir planen den Anschluss und schreiben das Angebot."],
      ["Wir melden die Wallbox und bestellen das Material."],
      [
        "Wir verlegen die Leitung und montieren die Wallbox.",
        "Bitte halten Sie den Stellplatz frei.",
      ],
      ["Sie können laden. Es fehlen nur noch Unterlagen und Rechnung."],
    ]),
    requirements: [
      METER_CUPBOARD,
      need("photo", "stellplatz", "Platz für die Wallbox", {
        hint: "Die Wand, an der sie hängen soll, und das Auto oder der leere Stellplatz.",
      }),
      need("photo", "leitungsweg", "Weg vom Zählerkasten zum Stellplatz", {
        hint: "Mehrere Fotos sind in Ordnung, in der Reihenfolge des Weges.",
        optional: true,
      }),
      need("photo", "wallbox-fertig", "Montierte Wallbox", {
        from: "crew",
        phase: 3,
        step: "Wallbox montieren",
      }),
      INSPECTION(),
    ],
  },
  klima: {
    name: "Klimaanlage",
    description: "Angenehm kühle Räume im Sommer.",
    icon: "klima",
    hasTemplate: true,
    measure: {
      label: "Innengeräte",
      unit: "Stück",
      from: "answer",
      key: "anzahl",
    },
    duration: [4, 4, 2],
    capabilities: [tradeKey("kaeltetechnik"), tradeKey("elektroinstallation")],
    phaseTexts: texts([
      ["Wir sehen uns Ihre Angaben zu den Räumen an."],
      ["Wir wählen die Geräte aus und schreiben das Angebot."],
      ["Wir bestellen die Geräte und planen den Termin."],
      [
        "Wir montieren die Geräte und verlegen die Leitungen.",
        "Bitte stellen Sie Möbel an den Montageplätzen zur Seite.",
      ],
      ["Die Anlage läuft. Sie bekommen die Unterlagen und die Rechnung."],
    ]),
    requirements: [
      need("photo", "raeume", "Jeder Raum, der gekühlt werden soll", {
        hint: "Aus einer Ecke in den Raum, mit der Außenwand und den Fenstern.",
      }),
      need("photo", "aussenwand", "Außenwand", {
        hint: "Die ganze Wand hinter den Räumen, mit etwas Abstand.",
      }),
      need("photo", "aussengeraet", "Platz für das Außengerät", {
        hint: "Mit etwas Abstand, damit man sieht, was daneben ist.",
      }),
      need("photo", "dach", "Dach mit dem Zugang", {
        hint: "Die Stelle am Dach und wie man dorthin kommt.",
        phase: 1,
        when: {
          from: "answer",
          key: "aussengeraet",
          op: "is",
          value: "dach",
          words: "„Wo könnte das Außengerät hin?“ ist Auf das Dach",
        },
      }),
      METER_CUPBOARD,
      need("photo", "geraete-fertig", "Montierte Geräte", {
        from: "crew",
        phase: 3,
        step: "Klimaanlage montieren",
      }),
      need("document", "dichtheit", "Protokoll der Dichtheitsprüfung", {
        from: "crew",
        phase: 3,
        step: STEP_TITLES.inbetriebnahme,
      }),
    ],
  },
  elektro: {
    name: "Elektroarbeiten",
    description: "Neue Leitungen, Erweiterungen und Reparaturen.",
    icon: "blitz",
    hasTemplate: true,
    measure: { label: "Aufwand", unit: "Stunden", from: "none", key: "" },
    duration: [0, 1, 1],
    capabilities: [tradeKey("elektroinstallation")],
    phaseTexts: texts([
      ["Wir sehen uns an, was zu tun ist."],
      ["Wir schreiben das Angebot."],
      ["Wir besorgen das Material und planen den Termin."],
      ["Wir führen die Arbeiten aus und prüfen alles."],
      ["Die Arbeit ist fertig. Sie bekommen die Unterlagen und die Rechnung."],
    ]),
    requirements: [
      METER_CUPBOARD,
      need("photo", "arbeitsbereich", "Wo gearbeitet werden soll", {
        hint: "Der ganze Raum oder Bereich, dazu die Stelle von nahe.",
      }),
      need("document", "plan", "Plan der Räume", {
        hint: "Eine Skizze mit der Hand reicht.",
        optional: true,
        phase: 1,
      }),
      need("photo", "leitungen", "Leitungen vor dem Schließen", {
        hint: "So, dass man später sieht, wo sie liegen.",
        from: "crew",
        phase: 3,
        step: "Elektroarbeiten ausführen",
      }),
      INSPECTION(),
    ],
  },
} as const satisfies Record<string, Shipped>;
export type ShippedKey = keyof typeof SHIPPED;

export const SHIPPED_KEYS = Object.keys(SHIPPED) as ShippedKey[];

export const isShippedKey = (value: unknown): value is ShippedKey =>
  SHIPPED_KEYS.includes(value as ShippedKey);

/** How it is called at the start, for choosing one. */
export const shippedName = (key: ShippedKey): string => SHIPPED[key].name;
export const shippedDescription = (key: ShippedKey): string =>
  SHIPPED[key].description;

/** As it comes along: a draft that is switched off. */
export function shippedService(shipped: ShippedKey, key = shipped as string) {
  const {
    name,
    description,
    icon,
    hasTemplate,
    requirements,
    measure,
    duration,
    capabilities,
    phaseTexts,
  }: Shipped = SHIPPED[shipped];
  const [baseHours, hoursPerUnit, people] = duration;
  const service: Service = {
    ...emptyService(key, name),
    description,
    icon,
    isDraft: true,
    origin: shipped,
    questionnaire: { formId: "", starter: shipped },
    templates: [{ key: hasTemplate ? `leistung-${shipped}` : "", when: null }],
    requirements: requirements.map((entry) => ({ ...entry })),
    measure: { ...measure },
    duration: { baseHours, hoursPerUnit, people },
    capabilities: [...(capabilities ?? [])],
  };
  if (phaseTexts) {
    service.phaseTexts = phaseTexts.map((text) => ({ ...text }));
  }
  return service;
}

/**
 * What a company has before it changes anything: Photovoltaik, working as it
 * always did. The others are added by „Neue Leistung“.
 */
export const startServices = (): Service[] => [
  { ...shippedService("pv"), isOn: true },
];

/** Tolerant; before anything was saved the one from the start. */
export const readServiceSetup = (stored: unknown): ServiceSetup => ({
  services:
    isObject(stored) && Array.isArray(stored.services)
      ? readServices(stored.services)
      : startServices(),
});
