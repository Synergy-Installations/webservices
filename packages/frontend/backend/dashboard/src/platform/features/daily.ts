import { defineFeatures } from "./definition";

/** „Alltag“: what people open every day. */
export const DAILY_FEATURES = defineFeatures({
  todayPage: {
    name: "Heute",
    description:
      "Eine Seite mit Terminen, fälligen Aufgaben und allem, was auf Sie wartet.",
    startsOn: false,
    knownTo: "crew",
    inProgress: true,
  },
  globalSearch: {
    name: "Suche",
    description:
      "Ein Feld oben auf der Seite durchsucht alles, was die Person sehen darf.",
    startsOn: false,
    knownTo: "everyone",
    inProgress: true,
  },
  allTasks: {
    name: "Alle Aufgaben",
    description:
      "Aufgaben aus allen Projekten in einer Liste, dazu Aufgaben ohne Projekt.",
    startsOn: false,
    knownTo: "crew",
    inProgress: true,
  },
  contacts: {
    name: "Kontakte",
    description:
      "Kunden und Firmen mit ihren Projekten, Angeboten, Rechnungen und Nachrichten an einem Ort.",
    startsOn: false,
    knownTo: "office",
    inProgress: true,
  },
  notificationCenter: {
    name: "Mitteilungen",
    description:
      "Eine Glocke zeigt, was neu ist. Jede Person stellt ein, was sie auch per E-Mail bekommt.",
    startsOn: false,
    knownTo: "everyone",
    effects: ["mails"],
    inProgress: true,
  },
  signatures: {
    name: "Unterschrift am Handy",
    description:
      "Kunden unterschreiben Abnahmeprotokoll und Zusatzleistungen direkt am Bildschirm.",
    startsOn: false,
    knownTo: "everyone",
    effects: ["customers"],
    inProgress: true,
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
