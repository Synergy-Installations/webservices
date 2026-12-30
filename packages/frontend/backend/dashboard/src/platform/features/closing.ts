import { defineFeatures } from "./definition";

/** „Abschluss“ */
export const CLOSING_FEATURES = defineFeatures({
  projectClosing: {
    name: "Projekt abschließen",
    description:
      "Am Ende zeigt das Dashboard, was noch fehlt, und vergleicht das Angebot mit dem, was gemacht wurde.",
    startsOn: false,
    knownTo: "office",
  },
  invoiceDrafts: {
    name: "Rechnungsentwürfe",
    description:
      "Aus dem Angebot und den Zusatzleistungen entsteht ein Entwurf.",
    startsOn: false,
    requires: "projectClosing",
    knownTo: "office",
    inProgress: true,
  },
  evaluation: {
    name: "Auswertung",
    description: "Geplante und echte Stunden und Kosten der Projekte.",
    startsOn: false,
    knownTo: "office",
    inProgress: true,
  },
  weeklyCheck: {
    name: "Wochen-Check",
    description: "Einmal in der Woche eine Liste, was liegen geblieben ist.",
    startsOn: false,
    knownTo: "office",
    effects: ["mails"],
    inProgress: true,
  },
  failureReport: {
    name: "Fehlerbericht",
    description:
      "Das Büro erfährt, wenn im Hintergrund etwas nicht geklappt hat, zum Beispiel eine E-Mail.",
    startsOn: false,
    knownTo: "office",
    effects: ["mails"],
    inProgress: true,
  },
});
