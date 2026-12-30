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
      "Kunde, Montageteam und Büro bekommen eine E-Mail mit Kalenderdatei, wenn ein Termin gebucht, verschoben oder abgesagt wird.",
    startsOn: true,
    knownTo: "office",
    effects: ["customers", "mails"],
  },
  bookingHold: {
    name: "Termin reservieren",
    description:
      "Büro oder Montageteam halten Tage frei, bis der Kunde beauftragt. Kommt kein Auftrag, werden sie von selbst wieder frei.",
    startsOn: false,
    knownTo: "everyone",
    effects: ["customers", "mails"],
    fields: {
      holdDays: {
        type: "number",
        label: "Reserviert für",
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
        : "Die Erinnerung muss kürzer sein als die Reservierung.",
  },
  teamConfirmation: {
    name: "Montageteam bestätigt den Termin",
    description:
      "Das Team sagt zu oder ab. Bei einer Absage bekommt das Büro eine E-Mail mit freien Teams.",
    startsOn: false,
    knownTo: "crew",
    effects: ["mails"],
  },
  equipment: {
    name: "Geräte und Fahrzeuge",
    description:
      "Gerüst, Leiterlift, Kran oder Anhänger zum Termin einteilen, jedes Gerät einmal am Tag. Die Liste steht bei „Teams & Anträge“.",
    startsOn: false,
    knownTo: "crew",
  },
  complexityDuration: {
    name: "Dauer nach Aufwand",
    description:
      "Dachart, Steildach, hohes Gebäude, erschwerte Verlegung, Speicher, Wallbox und Demontage verlängern die geplante Montage. Die Zuschläge stehen bei „Montagekalender“.",
    startsOn: false,
    knownTo: "office",
  },
});
