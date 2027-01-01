/**
 * Questionnaires to start with. Every company changes them as it likes, so
 * the words are neutral and nothing in them names a company. Pure.
 */
import type { CoreField } from "./coreFields";
import {
  emptyQuestion,
  EMPTY_OPTION,
  type FormOption,
  type FormPage,
  type FormQuestion,
  type QuestionnaireDefinition,
  readDefinition,
} from "./definition";
import type { FormIcon } from "./icons";
import type { QuestionKind } from "./kinds";

type OptionStart = [
  key: string,
  label: string,
  extra?: { icon?: FormIcon; means?: string; help?: string },
];

export const options = (list: OptionStart[]): FormOption[] =>
  list.map(([key, label, extra]) => ({
    ...EMPTY_OPTION,
    key,
    label,
    ...extra,
  }));

export const ask = (
  kind: QuestionKind,
  key: string,
  title: string,
  extra: Partial<FormQuestion> & { coreField?: CoreField } = {}
): FormQuestion => ({ ...emptyQuestion(kind, key), title, ...extra });

export const page = (
  key: string,
  title: string,
  questions: FormQuestion[],
  extra: Partial<FormPage> = {}
): FormPage => ({ key, title, text: "", questions, jumps: [], ...extra });

/** The last page of all of them. */
export const contactPage = (
  text = "Wohin dürfen wir uns melden?",
  before: FormQuestion[] = []
): FormPage =>
  page(
    "kontakt",
    "Ihre Kontaktdaten",
    [
      ...before,
      ask("contact", "kontakt-daten", "Kontakt"),
      ask("text", "nachricht", "Möchten Sie uns noch etwas sagen?", {
        coreField: "message",
        isLong: true,
      }),
      ask(
        "consent",
        "datenschutz",
        "Ich bin einverstanden, dass meine Angaben für die Bearbeitung meiner Anfrage verwendet werden.",
        { required: true }
      ),
    ],
    { text }
  );

export const address = ask("address", "adresse", "Wo ist die Baustelle?", {
  required: true,
  coreField: "address",
});
export const photos = (title: string, help: string) =>
  ask("files", "fotos", title, { help, fileKinds: "all", maxFiles: 10 });

const ROOFS = options([
  ["ziegel", "Ziegel", { icon: "dach", means: "wärmepumpe" }],
  ["trapez", "Trapezblech", { icon: "dach", means: "trapez" }],
  ["falz", "Blech mit Falz", { icon: "dach", means: "falz" }],
  ["flachdach", "Flachdach", { icon: "flachdach", means: "flachdach" }],
  ["fassade", "Fassade", { icon: "fassade", means: "fassade" }],
  ["freiflaeche", "Freifläche", { icon: "baum", means: "freilache" }],
  ["anderes", "Etwas anderes", { icon: "frage", means: "klimasysteme-1" }],
]);

export interface Starter {
  name: string;
  description: string;
  definition: Partial<QuestionnaireDefinition>;
}

export const STARTERS = {
  pv: {
    name: "PV-Montage",
    description: "Dach, Leistung, Komponenten, Fotos und Wunschtermin.",
    definition: {
      title: "Anfrage für Ihre PV-Anlage",
      intro:
        "In wenigen Schritten zu Ihrem Angebot. Was Sie nicht wissen, lassen Sie einfach aus.",
      pages: [
        page("umfang", "Was sollen wir tun?", [
          ask("cards", "arbeiten", "Bis wohin sollen wir arbeiten?", {
            several: true,
            required: true,
            coreField: "handover",
            help: "Mehrere Antworten sind möglich.",
            options: options([
              [
                "paneele",
                "Paneele montieren",
                { icon: "dach", means: "photovoltaic" },
              ],
              [
                "schutz",
                "Überspannungsschutz",
                { icon: "blitz", means: "kabelweg" },
              ],
              [
                "wechselrichter",
                "Wechselrichter anschließen",
                { icon: "stecker", means: "wärmepumpe" },
              ],
              [
                "speicher",
                "Speicher anschließen",
                { icon: "batterie", means: "speicher" },
              ],
              [
                "anschluss",
                "Anschluss ans Stromnetz",
                { icon: "haus", means: "ac-installation" },
              ],
              [
                "zusatz",
                "Weitere Arbeiten",
                { icon: "werkzeug", means: "zusatzarbeiten" },
              ],
            ]),
          }),
          ask("text", "zusatz-text", "Welche weiteren Arbeiten?", {
            isLong: true,
            showIf: { question: "arbeiten", op: "is", value: "zusatz" },
          }),
          ask("yesNo", "material-da", "Haben Sie das Material schon?"),
          ask("multiple", "komponenten", "Was sollen wir liefern?", {
            several: true,
            coreField: "components",
            showIf: { question: "material-da", op: "is", value: false },
            options: options([
              ["paneele", "Paneele", { means: "paneele" }],
              [
                "unterkonstruktion",
                "Unterkonstruktion",
                { means: "unterkonstruktion" },
              ],
              ["wechselrichter", "Wechselrichter", { means: "wechselrichter" }],
              ["speicher", "Speicher", { means: "speicher" }],
              ["notstrom", "Notstrom", { means: "notstrom" }],
              ["energiemanager", "Energiemanager", { means: "energiemanager" }],
              ["wallbox", "Wallbox", { means: "wallbox" }],
            ]),
          }),
        ]),
        page("anlage", "Ihre Anlage", [
          ask("number", "leistung", "Wie groß soll die Anlage werden?", {
            coreField: "kwp",
            unit: "kWp",
            min: 1,
            max: 100,
            step: 0.5,
            hasSlider: true,
            help: "Ein Einfamilienhaus hat oft zwischen 5 und 15 kWp.",
          }),
          ask("number", "anzahl", "Wie viele Paneele sind es?", {
            coreField: "moduleCount",
            min: 1,
            max: 2000,
            showIf: { question: "material-da", op: "is", value: true },
          }),
        ]),
        page("dach", "Das Dach", [
          ask("cards", "dachart", "Worauf wird montiert?", {
            coreField: "roof",
            required: true,
            options: ROOFS,
          }),
          ask("number", "neigung", "Wie steil ist das Dach?", {
            coreField: "tilt",
            unit: "°",
            min: 0,
            max: 90,
            step: 5,
            hasSlider: true,
            showIf: {
              join: "all",
              of: [
                { question: "dachart", op: "isNot", value: "flachdach" },
                { question: "dachart", op: "isNot", value: "fassade" },
                { question: "dachart", op: "isNot", value: "freiflaeche" },
              ],
            },
          }),
          ask("number", "hoehe", "Wie hoch ist das Gebäude ungefähr?", {
            coreField: "height",
            unit: "m",
            min: 1,
            max: 60,
          }),
          photos(
            "Fotos und Pläne",
            "Am besten das Dach, der Zählerkasten und vorhandene Pläne."
          ),
        ]),
        page("ort", "Ort und Zeit", [
          address,
          ask("choice", "zeitraum", "Wann soll es losgehen?", {
            options: options([
              ["bald", "So bald wie möglich"],
              ["quartal", "In den nächsten drei Monaten"],
              ["spaeter", "Später"],
              ["offen", "Weiß ich noch nicht"],
            ]),
          }),
        ]),
        contactPage(),
      ],
    },
  },
  heatPump: {
    name: "Wärmepumpe",
    description: "Haus, bisherige Heizung, Verbrauch und Heizkörper.",
    definition: {
      title: "Anfrage für eine Wärmepumpe",
      intro:
        "Ein paar Fragen zu Ihrem Haus, dann melden wir uns mit einem Vorschlag.",
      pages: [
        page("haus", "Ihr Haus", [
          ask("cards", "gebaeude", "Worum geht es?", {
            required: true,
            options: options([
              ["neubau", "Neubau", { icon: "werkzeug" }],
              ["haus", "Bestehendes Haus", { icon: "haus" }],
              ["betrieb", "Betrieb oder Wohnanlage", { icon: "firma" }],
            ]),
          }),
          ask("number", "flaeche", "Wie viel Fläche wird geheizt?", {
            unit: "m²",
            min: 20,
            max: 5000,
          }),
          ask("choice", "daemmung", "Wie gut ist das Haus gedämmt?", {
            showIf: { question: "gebaeude", op: "isNot", value: "neubau" },
            options: options([
              ["gut", "Gut oder vor Kurzem saniert"],
              ["teilweise", "Teilweise"],
              ["kaum", "Kaum"],
              ["unbekannt", "Weiß ich nicht"],
            ]),
          }),
        ]),
        page(
          "heizung",
          "Die bisherige Heizung",
          [
            ask("cards", "heizung", "Womit heizen Sie jetzt?", {
              options: options([
                ["gas", "Gas", { icon: "flamme" }],
                ["oel", "Öl", { icon: "tropfen" }],
                ["holz", "Holz oder Pellets", { icon: "baum" }],
                ["strom", "Strom", { icon: "blitz" }],
                ["fernwaerme", "Fernwärme", { icon: "firma" }],
                ["anderes", "Etwas anderes", { icon: "frage" }],
              ]),
            }),
            ask("text", "verbrauch", "Wie viel verbrauchen Sie im Jahr?", {
              help: "So wie es auf der Rechnung steht, zum Beispiel 2.000 Liter.",
            }),
          ].map((question) => ({
            ...question,
            showIf: { question: "gebaeude", op: "isNot", value: "neubau" },
          })) as FormQuestion[]
        ),
        page("waerme", "Wärme und Warmwasser", [
          ask("multiple", "verteilung", "Wie kommt die Wärme in die Räume?", {
            several: true,
            options: options([
              ["fussboden", "Fußbodenheizung"],
              ["heizkoerper", "Heizkörper"],
              ["anderes", "Anders oder noch offen"],
            ]),
          }),
          ask("yesNo", "warmwasser", "Soll sie auch das Warmwasser machen?"),
          ask("yesNo", "kuehlen", "Möchten Sie im Sommer kühlen?"),
          photos(
            "Fotos",
            "Heizraum, Zählerkasten und der Platz, an dem das Gerät stehen könnte."
          ),
        ]),
        contactPage(undefined, [address]),
      ],
    },
  },
  electric: {
    name: "Elektroinstallation",
    description: "Neubau, Erweiterung oder Störung, mit Fotos.",
    definition: {
      title: "Anfrage für Elektroarbeiten",
      intro: "Sagen Sie uns kurz, was zu tun ist.",
      pages: [
        page(
          "arbeit",
          "Was ist zu tun?",
          [
            ask("cards", "art", "Worum geht es?", {
              required: true,
              options: options([
                ["neu", "Neue Installation", { icon: "haus" }],
                ["erweitern", "Etwas erweitern", { icon: "stecker" }],
                ["wallbox", "Wallbox", { icon: "auto" }],
                ["stoerung", "Störung oder Reparatur", { icon: "blitz" }],
                ["pruefung", "Prüfung mit Befund", { icon: "haken" }],
              ]),
            }),
          ],
          {
            jumps: [
              {
                if: { question: "art", op: "is", value: "stoerung" },
                to: "stoerung",
              },
            ],
          }
        ),
        page(
          "umfang",
          "Der Umfang",
          [
            ask("choice", "gebaeude", "Wo wird gearbeitet?", {
              options: options([
                ["wohnung", "Wohnung"],
                ["haus", "Haus"],
                ["betrieb", "Betrieb"],
                ["aussen", "Im Freien"],
              ]),
            }),
            ask("text", "beschreibung", "Was soll gemacht werden?", {
              isLong: true,
              required: true,
              placeholder: "Zum Beispiel: drei Steckdosen in der Küche",
            }),
            ask("date", "wunschtag", "Bis wann soll es fertig sein?", {
              onlyFuture: true,
            }),
          ],
          { jumps: [{ if: null, to: "bilder" }] }
        ),
        page("stoerung", "Die Störung", [
          ask("note", "gefahr", "Bei Brandgeruch oder Rauch", {
            help: "Schalten Sie den Strom am Zählerkasten ab und rufen Sie die Feuerwehr (122).",
          }),
          ask("text", "was-ist", "Was funktioniert nicht?", {
            isLong: true,
            required: true,
          }),
          ask("yesNo", "strom-weg", "Ist der Strom ganz weg?"),
        ]),
        page("bilder", "Fotos", [
          photos("Fotos", "Zählerkasten und die Stelle, um die es geht."),
        ]),
        contactPage(undefined, [address]),
      ],
    },
  },
  visit: {
    name: "Besichtigung anfragen",
    description: "Kurz: worum es geht, wo und wann jemand Zeit hat.",
    definition: {
      title: "Besichtigung anfragen",
      intro: "Wir kommen vorbei und schauen uns alles gemeinsam mit Ihnen an.",
      pages: [
        page("termin", "Worum geht es?", [
          ask("text", "vorhaben", "Was haben Sie vor?", {
            isLong: true,
            required: true,
          }),
          address,
          ask("multiple", "zeiten", "Wann haben Sie meistens Zeit?", {
            several: true,
            options: options([
              ["vormittag", "Vormittag"],
              ["mittag", "Mittag"],
              ["nachmittag", "Nachmittag"],
              ["abend", "Abend"],
            ]),
          }),
          ask("date", "wunschtag", "Haben Sie einen Wunschtag?", {
            onlyFuture: true,
          }),
          photos("Fotos", "Wenn Sie schon welche haben."),
        ]),
        contactPage(),
      ],
    },
  },
  contact: {
    name: "Kontakt",
    description: "Eine Seite: Name, Nachricht, fertig.",
    definition: {
      title: "Schreiben Sie uns",
      intro: "",
      pages: [contactPage("")],
    },
  },
} as const satisfies Record<string, Starter>;
export type StarterKey = keyof typeof STARTERS;

export const STARTER_KEYS = Object.keys(STARTERS) as StarterKey[];

export const isStarterKey = (value: unknown): value is StarterKey =>
  STARTER_KEYS.includes(value as StarterKey);

/** One empty page with the contact. */
export const EMPTY_START: Partial<QuestionnaireDefinition> = {
  pages: [page("start", "", []), contactPage()],
};

/** A new questionnaire; without a starter an empty one. */
export const starterDefinition = (
  key: StarterKey | null
): QuestionnaireDefinition =>
  readDefinition(key ? STARTERS[key].definition : EMPTY_START);
