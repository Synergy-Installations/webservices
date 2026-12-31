import { defineFeatures } from "./definition";

/** „Alltag“: what people open every day. */
export const DAILY_FEATURES = defineFeatures({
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
    inProgress: true,
  },
  paymentTracking: {
    name: "Zahlungen verfolgen",
    description:
      "Sie tragen Zahlungen ein und sehen, welche Rechnungen offen oder überfällig sind.",
    startsOn: false,
    requires: "invoiceDrafts",
    knownTo: "office",
    inProgress: true,
  },
});
