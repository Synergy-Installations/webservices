import { isNumberPrefix } from "../numberPrefix";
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
      "Aus dem Angebot und dem, was gemacht wurde, entsteht ein Entwurf. Verschickt wird nichts von selbst.",
    startsOn: false,
    requires: "projectClosing",
    knownTo: "office",
    fields: {
      numberPrefix: {
        type: "text",
        label: "Rechnungsnummern beginnen mit",
        help: "Höchstens 8 Buchstaben oder Ziffern. Bitte anders als bei Rechnungen, die Sie woanders schreiben, damit keine Nummer zweimal vorkommt.",
        maxLength: 8,
        standard: "RE",
      },
      paymentDays: {
        type: "number",
        label: "Zahlungsziel",
        unit: "Tage",
        min: 0,
        max: 90,
        standard: 14,
      },
    },
    check: ({ numberPrefix }: { numberPrefix: string }) =>
      isNumberPrefix(numberPrefix)
        ? null
        : "Rechnungsnummern dürfen nur mit Buchstaben oder Ziffern beginnen.",
  },
  evaluation: {
    name: "Auswertung",
    description:
      "Wie viele Anfragen offen sind, wie lange alles dauert und was aus den Angeboten wird.",
    startsOn: false,
    knownTo: "office",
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
