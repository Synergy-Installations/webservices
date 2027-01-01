/**
 * The questionnaires the shipped services start with. Those there already
 * are (forms/starters.ts) stay as they are; the others are written here. The
 * words are neutral, without prices and without promises. Pure.
 */
import {
  type FormPage,
  type QuestionnaireDefinition,
  readDefinition,
} from "../forms/definition";
import {
  address,
  ask,
  contactPage,
  EMPTY_START,
  options,
  page,
  photos,
  type Starter,
  STARTERS,
} from "../forms/starters";

/** The heat load is the size of the job, so it is asked for. */
const heatPumpPages: FormPage[] = STARTERS.heatPump.definition.pages.map(
  (entry) =>
    entry.key === "waerme"
      ? {
          ...entry,
          questions: [
            ask("number", "heizlast", "Kennen Sie die Heizlast des Hauses?", {
              unit: "kW",
              min: 1,
              max: 200,
              step: 0.1,
              help: "Sie steht manchmal im Energieausweis. Wenn Sie sie nicht wissen, lassen Sie das Feld leer.",
            }),
            ...entry.questions,
          ],
        }
      : entry
);

export const SERVICE_STARTERS: Readonly<Record<string, Starter>> = {
  pv: STARTERS.pv,
  speicher: {
    name: "Stromspeicher",
    description: "Bestehende Anlage, Größe, Notstrom und Aufstellort.",
    definition: {
      title: "Anfrage für einen Stromspeicher",
      intro:
        "Ein paar Fragen zu Ihrer Anlage, dann melden wir uns mit einem Vorschlag.",
      pages: [
        page("bestand", "Ihre Anlage", [
          ask("yesNo", "pv-da", "Haben Sie schon eine PV-Anlage?", {
            required: true,
          }),
          ask("number", "pv-groesse", "Wie groß ist sie ungefähr?", {
            unit: "kWp",
            min: 0.5,
            max: 1000,
            step: 0.1,
            showIf: { question: "pv-da", op: "is", value: true },
          }),
          ask("text", "wechselrichter", "Welcher Wechselrichter ist es?", {
            help: "Hersteller und Typ stehen auf dem Gerät.",
            showIf: { question: "pv-da", op: "is", value: true },
          }),
          ask("number", "verbrauch", "Wie viel Strom brauchen Sie im Jahr?", {
            unit: "kWh",
            min: 100,
            max: 1_000_000,
            help: "Der Wert steht auf Ihrer Stromrechnung.",
          }),
        ]),
        page("speicher", "Der Speicher", [
          ask("number", "groesse", "Haben Sie eine Größe im Sinn?", {
            unit: "kWh",
            min: 1,
            max: 1000,
            step: 0.5,
            help: "Wenn nicht, schlagen wir Ihnen eine vor.",
          }),
          ask(
            "choice",
            "notstrom",
            "Soll er bei einem Stromausfall weiterhelfen?",
            {
              options: options([
                ["haus", "Ja, für das ganze Haus"],
                ["teile", "Ja, für das Wichtigste"],
                ["nein", "Nein"],
                ["offen", "Weiß ich noch nicht"],
              ]),
            }
          ),
          ask("cards", "aufstellort", "Wo soll er stehen?", {
            options: options([
              ["keller", "Keller", { icon: "haus" }],
              ["technikraum", "Technikraum", { icon: "werkzeug" }],
              ["garage", "Garage", { icon: "auto" }],
              ["offen", "Noch offen", { icon: "frage" }],
            ]),
          }),
          photos(
            "Fotos",
            "Wechselrichter, Zählerkasten und der Platz für den Speicher."
          ),
        ]),
        contactPage(undefined, [address]),
      ],
    },
  },
  waermepumpe: {
    ...STARTERS.heatPump,
    definition: { ...STARTERS.heatPump.definition, pages: heatPumpPages },
  },
  wallbox: {
    name: "Wallbox",
    description: "Anzahl, Stellplatz, Leitungsweg und Fahrzeug.",
    definition: {
      title: "Anfrage für eine Wallbox",
      intro: "Wenige Fragen, damit wir den Anschluss richtig planen.",
      pages: [
        page("wallbox", "Die Wallbox", [
          ask("number", "anzahl", "Wie viele Wallboxen brauchen Sie?", {
            required: true,
            unit: "Stück",
            min: 1,
            max: 100,
          }),
          ask("cards", "stellplatz", "Wo steht das Auto?", {
            required: true,
            options: options([
              ["garage", "Garage", { icon: "haus" }],
              ["carport", "Carport", { icon: "dach" }],
              ["freien", "Im Freien", { icon: "baum" }],
              ["tiefgarage", "Tiefgarage", { icon: "firma" }],
            ]),
          }),
          ask("choice", "geraet-da", "Haben Sie die Wallbox schon?", {
            options: options([
              ["ja", "Ja"],
              ["nein", "Nein, bitte anbieten"],
            ]),
          }),
          ask("text", "geraet", "Welche ist es?", {
            help: "Hersteller und Typ.",
            showIf: { question: "geraet-da", op: "is", value: "ja" },
          }),
        ]),
        page("anschluss", "Der Anschluss", [
          ask(
            "number",
            "entfernung",
            "Wie weit ist es vom Zählerkasten bis zum Stellplatz?",
            {
              unit: "m",
              min: 1,
              max: 500,
              help: "Ungefähr reicht.",
            }
          ),
          ask(
            "yesNo",
            "ueberschuss",
            "Möchten Sie mit eigenem Solarstrom laden?"
          ),
          photos(
            "Fotos",
            "Zählerkasten, der Platz für die Wallbox und der Weg dazwischen."
          ),
        ]),
        contactPage(undefined, [address]),
      ],
    },
  },
  klima: {
    name: "Klimaanlage",
    description: "Räume, Platz für das Außengerät und Leitungsweg.",
    definition: {
      title: "Anfrage für eine Klimaanlage",
      intro:
        "Ein paar Fragen zu den Räumen, dann melden wir uns mit einem Vorschlag.",
      pages: [
        page("raeume", "Die Räume", [
          ask("number", "anzahl", "Wie viele Räume sollen gekühlt werden?", {
            required: true,
            unit: "Räume",
            min: 1,
            max: 100,
          }),
          ask("number", "flaeche", "Wie groß sind sie zusammen?", {
            unit: "m²",
            min: 5,
            max: 10_000,
          }),
          ask("yesNo", "dachgeschoss", "Liegt ein Raum direkt unter dem Dach?"),
          ask("yesNo", "heizen", "Möchten Sie damit auch heizen?"),
        ]),
        page("geraet", "Das Außengerät", [
          ask("cards", "aussengeraet", "Wo könnte das Außengerät hin?", {
            required: true,
            options: options([
              ["wand", "An die Wand", { icon: "fassade" }],
              ["boden", "Auf den Boden", { icon: "baum" }],
              ["dach", "Auf das Dach", { icon: "dach" }],
              ["balkon", "Auf den Balkon", { icon: "sonne" }],
              ["offen", "Weiß ich nicht", { icon: "frage" }],
            ]),
          }),
          ask("choice", "gebaeude", "Wem gehört das Gebäude?", {
            options: options([
              ["eigen", "Mir"],
              ["gemeinschaft", "Einer Eigentümergemeinschaft"],
              ["miete", "Ich wohne zur Miete"],
            ]),
            help: "Damit wir wissen, mit wem wir die Montage abstimmen.",
          }),
          photos(
            "Fotos",
            "Jeder Raum, die Außenwand und der Platz für das Außengerät."
          ),
        ]),
        contactPage(undefined, [address]),
      ],
    },
  },
  elektro: STARTERS.electric,
};

/** What a questionnaire of this service starts with; unknown: an empty one. */
export const serviceStarter = (key: string): QuestionnaireDefinition =>
  readDefinition(
    Object.prototype.hasOwnProperty.call(SERVICE_STARTERS, key)
      ? SERVICE_STARTERS[key].definition
      : EMPTY_START
  );
