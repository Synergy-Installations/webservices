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
  processes: {
    name: "Abläufe",
    description:
      "Was sich immer wiederholt, läuft Schritt für Schritt von selbst: Fehlendes anfordern, warten, nachfassen, um Zustimmung fragen. Zum Beispiel vom Fragebogen bis zur Übergabe.",
    startsOn: false,
    knownTo: "office",
    effects: ["customers", "mails"],
    fields: {
      hour: {
        type: "number",
        label: "Nach einer Wartezeit geht es weiter um",
        unit: "Uhr",
        min: 0,
        max: 20,
        standard: 8,
      },
      running: {
        type: "number",
        label: "Zugleich höchstens",
        unit: "laufende Abläufe",
        help: "Weitere warten, bis ein Platz frei ist.",
        min: 1,
        max: 2_000,
        standard: 300,
      },
      perDay: {
        type: "number",
        label: "Zusammen höchstens",
        unit: "Handlungen am Tag",
        help: "Schützt davor, dass ein falscher Ablauf sehr viele E-Mails schickt. Was übrig bleibt, folgt am nächsten Tag.",
        min: 1,
        max: 5_000,
        standard: 300,
      },
    },
  },
  processAssistant: {
    name: "Assistent in Abläufen",
    description:
      "In einem Ablauf führt Claude eine Anweisung in einfachen Worten aus. Von selbst darf er nur, was Sie dort ankreuzen. Alles andere legt er dem Büro vor.",
    startsOn: false,
    requires: "processes",
    knownTo: "office",
    effects: ["customers", "claude"],
    fields: {
      dollarsPerRun: {
        type: "number",
        label: "Je Ablauf und Projekt höchstens",
        unit: "Dollar",
        help: "Ungefähr gerechnet. Ist der Betrag erreicht, hält dieser Ablauf an und meldet sich beim Büro.",
        min: 0.1,
        max: 50,
        decimals: 1,
        standard: 1,
      },
      dollarsPerMonth: {
        type: "number",
        label: "Zusammen höchstens",
        unit: "Dollar im Monat",
        help: "Zusätzlich gilt die Grenze Ihrer Firma für Claude.",
        min: 1,
        max: 1_000,
        standard: 20,
      },
    },
  },
  processWebhooks: {
    name: "Andere Programme in Abläufen",
    description:
      "Ein Ablauf verständigt ein anderes Programm über das Internet, oder ein anderes Programm startet einen Ablauf. Angaben zu Kunden gehen nur hinaus, wenn Sie sie ankreuzen.",
    startsOn: false,
    requires: "processes",
    knownTo: "office",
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
