import { defineFeatures } from "./definition";

/** „Alltag“: what people open every day. */
export const DAILY_FEATURES = defineFeatures({
  tour: {
    name: "Rundgang",
    description:
      "Wer zum ersten Mal hier ist, wird durch die echten Seiten geführt und probiert alles an einem Beispiel aus, auch den Assistenten.",
    startsOn: false,
    knownTo: "everyone",
    inEveryPlan: true,
    effects: ["claude"],
    fields: {
      answers: {
        type: "choice",
        label: "Antworten des Assistenten im Rundgang",
        options: [
          { value: "real", label: "Echt, nur wenige Fragen" },
          { value: "saved", label: "Gespeicherte Beispiele, kostenlos" },
        ],
        standard: "real",
      },
      questions: {
        type: "number",
        label: "Echte Fragen je Person und Rundgang",
        unit: "Fragen",
        min: 1,
        max: 20,
        standard: 5,
        help: "Danach kommen gespeicherte Beispiele.",
      },
      showWho: {
        type: "yesNo",
        label: "Administratoren sehen, wer den Rundgang gemacht hat",
        help: "Nur fertig oder nicht, keine Zeiten.",
        standard: true,
      },
    },
  },
  todayPage: {
    name: "Heute",
    description:
      "Eine Seite mit Terminen, fälligen Aufgaben und allem, was auf Sie wartet.",
    startsOn: false,
    knownTo: "crew",
  },
  globalSearch: {
    name: "Suche",
    description:
      "Ein Feld oben auf der Seite durchsucht alles, was die Person sehen darf.",
    startsOn: false,
    knownTo: "everyone",
  },
  allTasks: {
    name: "Alle Aufgaben",
    description:
      "Aufgaben aus allen Projekten in einer Liste, dazu Aufgaben ohne Projekt.",
    startsOn: false,
    knownTo: "crew",
    requires: "stepTasks",
  },
  contacts: {
    name: "Kontakte",
    description:
      "Kunden und Firmen mit ihren Projekten, Angeboten, Rechnungen und Nachrichten an einem Ort.",
    startsOn: false,
    knownTo: "office",
  },
  fileLog: {
    name: "Wer hat welche Datei geöffnet?",
    description:
      "Administratoren sehen im Änderungsprotokoll, wer in den letzten 90 Tagen welche Datei geöffnet hat.",
    startsOn: false,
    knownTo: "office",
    inEveryPlan: true,
  },
  notificationCenter: {
    name: "Mitteilungen",
    description:
      "Eine Glocke zeigt, was neu ist. Jede Person stellt ein, was sie auch per E-Mail bekommt.",
    startsOn: false,
    knownTo: "everyone",
    effects: ["mails"],
    fields: {
      digestHour: {
        type: "number",
        label: "Gesammelte E-Mails um",
        unit: "Uhr",
        min: 0,
        max: 23,
        standard: 7,
      },
      digestDay: {
        type: "choice",
        label: "Wöchentliche E-Mails am",
        options: [
          { value: "Mon", label: "Montag" },
          { value: "Tue", label: "Dienstag" },
          { value: "Wed", label: "Mittwoch" },
          { value: "Thu", label: "Donnerstag" },
          { value: "Fri", label: "Freitag" },
          { value: "Sat", label: "Samstag" },
          { value: "Sun", label: "Sonntag" },
        ],
        standard: "Mon",
      },
      keepDays: {
        type: "number",
        label: "Mitteilungen aufheben",
        unit: "Tage",
        min: 7,
        max: 365,
        standard: 90,
      },
    },
  },
  signatures: {
    name: "Unterschrift am Handy",
    description:
      "Kunden unterschreiben Abnahmeprotokoll und Zusatzleistungen direkt am Bildschirm.",
    startsOn: false,
    knownTo: "everyone",
    effects: ["customers", "mails"],
    fields: {
      extraServices: {
        type: "yesNo",
        label: "Auch Zusatzleistungen unterschreiben lassen",
        help: "Sonst genügt dem Kunden ein Klick auf „Bestätigen“.",
        standard: true,
      },
      defectDays: {
        type: "number",
        label: "Mängel beheben innerhalb von",
        unit: "Tagen",
        min: 1,
        max: 365,
        standard: 14,
        help: "Vorschlag im Abnahmeprotokoll, dort änderbar.",
      },
    },
  },
  invoiceMails: {
    name: "Rechnungen verschicken",
    description:
      "Eine freigegebene Rechnung geht nach einem Klick per E-Mail an den Kunden.",
    startsOn: false,
    requires: "invoiceDrafts",
    knownTo: "office",
    effects: ["customers", "mails"],
  },
  paymentTracking: {
    name: "Zahlungen verfolgen",
    description:
      "Sie sehen, welche Rechnungen offen oder überfällig sind, lesen den Kontoauszug ein und erinnern nach einem Klick.",
    startsOn: false,
    requires: "invoiceDrafts",
    knownTo: "office",
    effects: ["customers", "mails"],
    fields: {
      transferCode: {
        type: "yesNo",
        label: "QR-Code zum Bezahlen auf neuen Rechnungen",
        help: "Der Kunde scannt ihn mit der App seiner Bank.",
        standard: true,
      },
      reminderDays: {
        type: "number",
        label: "Zahlungserinnerung vorschlagen",
        unit: "Tage nach dem Zahlungsziel",
        min: 1,
        max: 365,
        standard: 7,
      },
      firstDays: {
        type: "number",
        label: "1. Mahnung vorschlagen",
        unit: "Tage nach der Erinnerung",
        min: 1,
        max: 365,
        standard: 14,
      },
      secondDays: {
        type: "number",
        label: "2. Mahnung vorschlagen",
        unit: "Tage nach der 1. Mahnung",
        min: 1,
        max: 365,
        standard: 14,
      },
      termDays: {
        type: "number",
        label: "Neue Frist im Schreiben",
        unit: "Tage",
        min: 1,
        max: 90,
        standard: 10,
      },
      charges: {
        type: "yesNo",
        label: "Mahnspesen verlangen",
        help: "Nur, wenn es so vereinbart ist. Die Erinnerung ist immer ohne Spesen.",
        standard: false,
      },
      chargeAmount: {
        type: "number",
        label: "Mahnspesen je Mahnung",
        unit: "Euro",
        min: 0,
        max: 500,
        decimals: 2,
        standard: 10,
      },
    },
  },
  dataImport: {
    name: "Daten importieren",
    description:
      "Kunden, Projekte, Artikel, Termine, Aufgaben und offene Rechnungen aus Excel, CSV und Word übernehmen, mit Vorschau und Zurücknehmen.",
    startsOn: false,
    knownTo: "office",
    fields: {
      keepDays: {
        type: "number",
        label: "Dateien und Zurücknehmen aufheben",
        unit: "Tage",
        min: 7,
        max: 365,
        standard: 90,
      },
    },
  },
  dataImportReading: {
    name: "PDF und Fotos von Claude lesen lassen",
    description:
      "Claude liest beim Importieren auch PDF, Fotos und Word-Texte und hilft beim Zuordnen der Spalten.",
    startsOn: false,
    knownTo: "office",
    requires: "dataImport",
    effects: ["claude"],
  },
});
