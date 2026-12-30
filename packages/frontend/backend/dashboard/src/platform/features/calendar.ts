import { defineFeatures } from "./definition";

/** „Montagekalender“ */
export const CALENDAR_FEATURES = defineFeatures({
  customerSelfBooking: {
    name: "Kunden buchen den Montagetermin selbst",
    description:
      "Im Fragebogen und im Dashboard. Ausgeschaltet plant nur das Büro.",
    startsOn: true,
    knownTo: "everyone",
    effects: ["customers"],
  },
  bookingMails: {
    name: "E-Mails zum Montagetermin",
    description:
      "Kunde, Montageteam und Büro bekommen eine E-Mail, wenn ein Termin gebucht oder verschoben wird.",
    startsOn: true,
    knownTo: "office",
    effects: ["customers", "mails"],
  },
  bookingHold: {
    name: "Termin vormerken",
    description:
      "Ein Termin ist zuerst nur vorgemerkt. Bestätigt ihn niemand, wird er wieder frei.",
    startsOn: false,
    knownTo: "everyone",
    effects: ["customers", "mails"],
    inProgress: true,
    fields: {
      holdDays: {
        type: "number",
        label: "Vorgemerkt für",
        unit: "Tage",
        min: 1,
        max: 60,
        standard: 7,
      },
      reminderDaysBefore: {
        type: "number",
        label: "Erinnern",
        unit: "Tage vorher",
        min: 0,
        max: 30,
        standard: 2,
      },
    },
    check: ({ holdDays, reminderDaysBefore }) =>
      reminderDaysBefore < holdDays
        ? null
        : "Die Erinnerung muss kürzer sein als die Vormerkung.",
  },
  teamConfirmation: {
    name: "Montageteam bestätigt den Termin",
    description: "Das Team sagt zu oder ab, das Büro sieht den Stand.",
    startsOn: false,
    knownTo: "crew",
    effects: ["mails"],
    inProgress: true,
  },
  equipment: {
    name: "Geräte und Fahrzeuge",
    description:
      "Zum Termin einteilen, was gebraucht wird, und sehen, was schon vergeben ist.",
    startsOn: false,
    knownTo: "crew",
    inProgress: true,
  },
  complexityDuration: {
    name: "Dauer nach Aufwand",
    description:
      "Steile Dächer, hohe Gebäude und lange Kabelwege verlängern die geplante Montage.",
    startsOn: false,
    knownTo: "office",
    inProgress: true,
  },
});
