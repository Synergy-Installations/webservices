/**
 * The Vorlagen that come with the shipped services. Steps that every job has
 * are called the same as in the standard Vorlage, so a project with several
 * services has them once (services/steps.ts). Photovoltaik has none of its
 * own: it goes on using the standard Vorlage.
 *
 * Everyone in a project reads the titles and texts, also the customer: no
 * prices, no names of companies, nothing about laws.
 */
import type { ValueCondition } from "../builder/valueConditions";
import {
  STANDARD_TEMPLATE,
  STEP_TITLES,
  type StepKey,
} from "../templates/stepTemplates";
import type {
  TemplateDefinition,
  TemplateStepDefinition,
  TemplateTaskDefinition,
} from "../templates/templateDefinition";

type Tasks = readonly (string | TemplateTaskDefinition)[];

const tasksOf = (tasks: Tasks): TemplateTaskDefinition[] =>
  tasks.map((task) => (typeof task === "string" ? { title: task } : task));

/** Only complete with a photo. */
const photo = (title: string): TemplateTaskDefinition => ({
  title,
  needsPhoto: true,
});

/** A step every job has, with the tasks of this one. */
function common(
  key: StepKey,
  tasks: Tasks,
  changes: Partial<TemplateStepDefinition> = {}
): TemplateStepDefinition {
  const step = STANDARD_TEMPLATE.steps.find((entry) => entry.key === key)!;
  return {
    ...step,
    title: STEP_TITLES[key],
    when: null,
    tasks: tasksOf(tasks),
    ...changes,
  };
}

const NOTHING_TO_DO = "Sie müssen gerade nichts tun.";

const own = (
  key: string,
  title: string,
  phase: number,
  texts: { meaning: string; customer?: string; informCustomer?: boolean },
  tasks: Tasks,
  when: ValueCondition | null = null
): TemplateStepDefinition => ({
  key,
  title,
  phase,
  when,
  meaning: texts.meaning,
  customer: texts.customer ?? NOTHING_TO_DO,
  informCustomer: texts.informCustomer ?? false,
  tasks: tasksOf(tasks),
});

const answer = (
  key: string,
  value: string | boolean,
  words: string
): ValueCondition => ({ from: "answer", key, op: "is", value, words });

const INVOICE = common("rechnung", [
  "Rechnung erstellen und senden",
  "Zahlung prüfen",
]);
const DONE = common("abgeschlossen", [
  "Unterlagen übergeben",
  "Anfrage abschließen",
]);
const ACCESS = "Bitte sorgen Sie dafür, dass das Team Zugang hat.";

const template = (
  key: string,
  name: string,
  steps: TemplateStepDefinition[]
): TemplateDefinition => ({
  key: `leistung-${key}`,
  name,
  description: "Entwurf zum Anpassen.",
  isStandard: false,
  steps,
});

export const SHIPPED_TEMPLATES: Readonly<Record<string, TemplateDefinition>> = {
  speicher: template("speicher", "Stromspeicher", [
    common("anfrage", [
      "Persönlich Kontakt aufnehmen",
      "Fotos von Wechselrichter, Zählerkasten und Aufstellort prüfen",
      "Datenblätter der bestehenden Anlage anfordern",
    ]),
    common(
      "besichtigung",
      [
        "Wechselrichter prüfen: passt ein Speicher dazu?",
        "Aufstellort, Belüftung und Brandschutz prüfen",
        "Klären, was bei einem Stromausfall weiterlaufen soll",
        photo("Zählerkasten und Aufstellort fotografieren"),
      ],
      { meaning: "Wir sehen uns die bestehende Anlage und den Platz an." }
    ),
    common("angebot", [
      "Größe des Speichers festlegen",
      "Angebot erstellen",
      "Angebot senden und besprechen",
    ]),
    common("auftrag", [
      "Auftragsbestätigung senden",
      "Speicher beim Netzbetreiber anmelden",
      "Mögliche Förderungen mit dem Kunden prüfen",
    ]),
    common("material", ["Speicher und Zubehör bestellen"]),
    common("vorbereitung", [
      "Termin mit dem Kunden abstimmen",
      "Team einteilen",
    ]),
    own(
      "speicher-montieren",
      "Speicher montieren",
      3,
      {
        meaning: "Das Team stellt den Speicher auf und schließt ihn an.",
        customer: ACCESS,
        informCustomer: true,
      },
      [
        photo("Speicher aufstellen und befestigen"),
        photo("Leitungen und Absicherung anschließen"),
        photo("Typenschild fotografieren"),
      ]
    ),
    own(
      "notstrom-pruefen",
      "Notstrom prüfen",
      3,
      { meaning: "Wir testen, ob der Strom bei einem Ausfall weiterläuft." },
      ["Stromausfall nachstellen", "Ergebnis festhalten"],
      answer("notstrom", "haus", "„Notstrom“ ist Ja, für das ganze Haus")
    ),
    common(
      "inbetriebnahme",
      [
        "Speicher einstellen und testen",
        "Prüfbefund ablegen",
        "Fertigmeldung an den Netzbetreiber senden",
        "Bedienung erklären",
      ],
      { meaning: "Wir stellen den Speicher ein und erklären ihn." }
    ),
    INVOICE,
    DONE,
  ]),

  waermepumpe: template("waermepumpe", "Wärmepumpe", [
    common("anfrage", [
      "Persönlich Kontakt aufnehmen",
      "Letzte Heizkostenabrechnung und Fotos vom Heizraum prüfen",
      "Wünsche klären: Warmwasser, Kühlen, Zeitplan",
    ]),
    common(
      "besichtigung",
      [
        "Heizkörper, Vorlauftemperatur und Dämmung ansehen",
        "Standort für das Außengerät und Abstand zu den Nachbarn prüfen",
        "Platz im Heizraum und Leitungswege prüfen",
        "Zählerkasten und freie Leistung prüfen",
        photo("Heizraum und Standort des Außengeräts fotografieren"),
      ],
      { meaning: "Wir sehen uns das Haus und die bisherige Heizung an." }
    ),
    own(
      "heizlast",
      "Heizlast berechnen",
      1,
      { meaning: "Wir berechnen, wie viel Wärme Ihr Haus braucht." },
      ["Heizlast berechnen", "Gerät und Vorlauftemperatur festlegen"]
    ),
    common("angebot", ["Angebot erstellen", "Angebot senden und besprechen"]),
    common("auftrag", [
      "Auftragsbestätigung senden",
      "Wärmepumpe beim Netzbetreiber anmelden",
      "Mögliche Förderungen mit dem Kunden prüfen",
    ]),
    common(
      "planung",
      [
        "Hydraulik und Leitungswege planen",
        "Elektrischen Anschluss planen",
        "Aufstellplan für das Außengerät erstellen",
      ],
      { meaning: "Wir planen die Heizung und den Anschluss im Detail." }
    ),
    common("material", ["Wärmepumpe, Pufferspeicher und Zubehör bestellen"]),
    common("vorbereitung", [
      "Termin mit dem Kunden abstimmen",
      "Team einteilen",
      "Klären, wie lange die Heizung ausfällt",
    ]),
    own(
      "fundament",
      "Fundament und Leitungsweg",
      3,
      {
        meaning: "Wir bereiten den Platz für das Außengerät vor.",
        customer: ACCESS,
      },
      [
        photo("Fundament oder Sockel herstellen"),
        photo("Leitungen und Durchbruch vorbereiten"),
      ]
    ),
    own(
      "heizung-abbauen",
      "Alte Heizung abbauen",
      3,
      {
        meaning: "Wir bauen die bisherige Heizung ab.",
        customer: ACCESS,
      },
      ["Alte Heizung außer Betrieb nehmen", "Alte Heizung abbauen"],
      {
        from: "answer",
        key: "gebaeude",
        op: "isNot",
        value: "neubau",
        words: "„Worum geht es?“ ist nicht Neubau",
      }
    ),
    own(
      "waermepumpe-montieren",
      "Wärmepumpe montieren",
      3,
      {
        meaning: "Das Team montiert die Wärmepumpe und schließt sie an.",
        customer: ACCESS,
        informCustomer: true,
      },
      [
        photo("Außengerät aufstellen"),
        photo("Innengerät und Speicher anschließen"),
        photo("Rohrleitungen dämmen"),
        photo("Elektrischen Anschluss herstellen"),
      ]
    ),
    common(
      "inbetriebnahme",
      [
        "Dichtheit und Druck prüfen",
        "Heizung hydraulisch abgleichen und einstellen",
        "Protokoll der Inbetriebnahme ablegen",
        "Bedienung erklären",
      ],
      { meaning: "Wir stellen die Heizung ein und erklären sie." }
    ),
    INVOICE,
    DONE,
  ]),

  wallbox: template("wallbox", "Wallbox", [
    common("anfrage", [
      "Persönlich Kontakt aufnehmen",
      "Fotos von Zählerkasten und Stellplatz prüfen",
    ]),
    common(
      "besichtigung",
      [
        "Leitungsweg und Durchbrüche prüfen",
        "Zählerkasten und freie Leistung prüfen",
        photo("Leitungsweg fotografieren"),
      ],
      { meaning: "Wir sehen uns den Stellplatz und den Zählerkasten an." }
    ),
    common("angebot", ["Angebot erstellen", "Angebot senden und besprechen"]),
    common("auftrag", [
      "Auftragsbestätigung senden",
      "Wallbox beim Netzbetreiber melden",
    ]),
    common("material", ["Wallbox, Leitung und Absicherung bestellen"]),
    common("vorbereitung", [
      "Termin mit dem Kunden abstimmen",
      "Team einteilen",
    ]),
    own(
      "wallbox-montieren",
      "Wallbox montieren",
      3,
      {
        meaning: "Wir verlegen die Leitung und montieren die Wallbox.",
        customer: "Bitte halten Sie den Stellplatz frei.",
        informCustomer: true,
      },
      [
        photo("Leitung verlegen"),
        photo("Absicherung im Zählerkasten einbauen"),
        photo("Wallbox montieren und anschließen"),
      ]
    ),
    common(
      "inbetriebnahme",
      [
        "Messung durchführen, Prüfbefund ablegen",
        "Probeladen",
        "Bedienung erklären",
      ],
      { meaning: "Wir prüfen die Wallbox und laden zur Probe." }
    ),
    INVOICE,
    DONE,
  ]),

  klima: template("klima", "Klimaanlage", [
    common("anfrage", [
      "Persönlich Kontakt aufnehmen",
      "Räume, Größen und Wünsche klären",
    ]),
    common(
      "besichtigung",
      [
        "Kühlbedarf der Räume aufnehmen",
        "Standort für das Außengerät prüfen",
        "Leitungsweg und Ablauf für das Kondenswasser prüfen",
        photo("Räume und Außenwand fotografieren"),
      ],
      { meaning: "Wir sehen uns die Räume und den Platz für das Gerät an." }
    ),
    common("angebot", [
      "Geräte auswählen",
      "Angebot erstellen",
      "Angebot senden und besprechen",
    ]),
    common("auftrag", [
      "Auftragsbestätigung senden",
      "Klären, ob jemand der Montage zustimmen muss",
    ]),
    common("material", ["Geräte, Leitungen und Halterungen bestellen"]),
    common("vorbereitung", [
      "Termin mit dem Kunden abstimmen",
      "Team einteilen",
    ]),
    own(
      "dach-vorbereiten",
      "Arbeiten am Dach vorbereiten",
      2,
      { meaning: "Wir planen den sicheren Zugang zum Dach." },
      ["Zugang und Absturzsicherung klären", "Befestigung am Dach festlegen"],
      answer(
        "aussengeraet",
        "dach",
        "„Wo könnte das Außengerät hin?“ ist Auf das Dach"
      )
    ),
    own(
      "klima-montieren",
      "Klimaanlage montieren",
      3,
      {
        meaning: "Das Team montiert die Geräte und verlegt die Leitungen.",
        customer: "Bitte stellen Sie Möbel an den Montageplätzen zur Seite.",
        informCustomer: true,
      },
      [
        photo("Außengerät befestigen"),
        photo("Leitungen und Kondensatablauf verlegen"),
        photo("Innengeräte montieren"),
        "Elektrischen Anschluss herstellen",
      ]
    ),
    common(
      "inbetriebnahme",
      [
        "Dichtheit prüfen und Protokoll ablegen",
        "Geräte einstellen und testen",
        "Bedienung und Reinigung der Filter erklären",
      ],
      { meaning: "Wir prüfen die Anlage und erklären die Bedienung." }
    ),
    INVOICE,
    DONE,
  ]),

  elektro: template("elektro", "Elektroarbeiten", [
    common("anfrage", [
      "Persönlich Kontakt aufnehmen",
      "Umfang und Fotos prüfen",
    ]),
    common(
      "besichtigung",
      [
        "Bestehende Installation ansehen",
        "Umfang und Wünsche aufnehmen",
        photo("Verteiler und Arbeitsbereich fotografieren"),
      ],
      { meaning: "Wir sehen uns vor Ort an, was zu tun ist." }
    ),
    common("angebot", ["Angebot erstellen", "Angebot senden und besprechen"]),
    common("auftrag", ["Auftragsbestätigung senden"]),
    common("material", ["Material bestellen"]),
    common("vorbereitung", [
      "Termin mit dem Kunden abstimmen",
      "Team einteilen",
    ]),
    own(
      "elektro-ausfuehren",
      "Elektroarbeiten ausführen",
      3,
      {
        meaning: "Das Team führt die Arbeiten aus.",
        customer: ACCESS,
        informCustomer: true,
      },
      [
        photo("Leitungen verlegen, vor dem Schließen fotografieren"),
        "Geräte, Schalter und Steckdosen montieren",
        photo("Verteiler anschließen und beschriften"),
      ]
    ),
    own(
      "elektro-pruefen",
      "Prüfung mit Befund",
      3,
      { meaning: "Wir messen die Installation und halten das Ergebnis fest." },
      ["Messung durchführen", "Prüfbefund ablegen"]
    ),
    INVOICE,
    DONE,
  ]),
};
