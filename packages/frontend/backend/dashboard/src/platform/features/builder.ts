import { defineFeatures } from "./definition";

/** „Anpassen“: what a company sets up for itself. */
export const BUILDER_FEATURES = defineFeatures({
  menuEditor: {
    name: "Menü und Startseite anpassen",
    description:
      "Sie bestimmen, was im Menü und auf der Startseite steht und wer es sieht.",
    startsOn: false,
    knownTo: "everyone",
  },
  services: {
    name: "Leistungen",
    description:
      "Sie legen fest, was Ihre Firma anbietet: mit Fragebogen, Schritten und allem, was dafür gebraucht wird. Angebot, Termin und Auswertung richten sich danach.",
    startsOn: false,
    knownTo: "everyone",
  },
  ownFields: {
    name: "Eigene Felder",
    description:
      "Projekte, Schritte und Aufgaben bekommen Angaben, die Sie selbst festlegen.",
    startsOn: false,
    knownTo: "everyone",
  },
  ownRoles: {
    name: "Eigene Rollen",
    description:
      "Sie legen Rollen mit Namen und Rechten an und teilen sie Personen zu.",
    startsOn: false,
    knownTo: "office",
  },
  mailTexts: {
    name: "Eigene Texte",
    description:
      "Sie schreiben die Texte in E-Mails, Angeboten, Rechnungen und Protokollen selbst.",
    startsOn: false,
    knownTo: "office",
  },
  automations: {
    name: "Regeln",
    description:
      "Das Dashboard erledigt etwas von selbst, sobald etwas anderes passiert. Zum Beispiel legt es eine Aufgabe an, wenn ein Angebot angenommen ist.",
    startsOn: false,
    knownTo: "office",
    effects: ["mails"],
    fields: {
      hour: {
        type: "number",
        label: "Regeln, die einige Tage warten, laufen ab",
        unit: "Uhr",
        min: 0,
        max: 20,
        standard: 8,
      },
      perHour: {
        type: "number",
        label: "Höchstens",
        unit: "Regeln pro Stunde",
        help: "Schützt davor, dass eine falsche Regel sehr viele E-Mails schickt.",
        min: 1,
        max: 500,
        standard: 50,
      },
    },
  },
  assistantKnowledge: {
    name: "Wissen für den Assistenten",
    description:
      "Sie schreiben auf, was der Assistent über Ihre Firma wissen soll.",
    startsOn: false,
    knownTo: "office",
  },
  settingsHistory: {
    name: "Verlauf der Einstellungen",
    description:
      "Sie sehen frühere Fassungen, holen eine zurück und nehmen Ihre Einstellungen als Datei mit.",
    startsOn: false,
    knownTo: "office",
  },
});
