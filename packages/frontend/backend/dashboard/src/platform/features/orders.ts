import { defineFeatures } from "./definition";

/** „Aufträge“ */
export const ORDER_FEATURES = defineFeatures({
  stepTasks: {
    name: "Aufgaben zum Abhaken",
    description:
      "In den Schritten stehen Aufgaben mit Termin und zuständiger Person.",
    startsOn: false,
    knownTo: "everyone",
    inProgress: true,
  },
  taskReminders: {
    name: "An Aufgaben erinnern",
    description: "Wer zuständig ist, bekommt vor dem Termin eine E-Mail.",
    startsOn: false,
    requires: "stepTasks",
    knownTo: "office",
    effects: ["mails"],
    inProgress: true,
    fields: {
      daysBefore: {
        type: "number",
        label: "Erinnern",
        unit: "Tage vorher",
        min: 0,
        max: 30,
        standard: 2,
      },
    },
  },
  customerStepMail: {
    name: "E-Mail an Kunden beim nächsten Schritt",
    description: "Kunden erfahren per E-Mail, wenn ihr Projekt weitergeht.",
    startsOn: false,
    knownTo: "office",
    effects: ["customers", "mails"],
    inProgress: true,
  },
  materialList: {
    name: "Materialliste",
    description: "Je Projekt eine Liste, was gebraucht wird und wo es liegt.",
    startsOn: false,
    knownTo: "crew",
    inProgress: true,
  },
  extraServices: {
    name: "Zusatzleistungen",
    description:
      "Mehrarbeit auf der Baustelle festhalten und vom Kunden bestätigen lassen.",
    startsOn: false,
    knownTo: "everyone",
    effects: ["customers"],
    inProgress: true,
  },
  workDocuments: {
    name: "Unterlagen für die Baustelle",
    description:
      "Arbeitsanweisung, Baustelleninfo und Montageübersicht aus den Projektdaten.",
    startsOn: false,
    knownTo: "crew",
    inProgress: true,
  },
  workDocumentAiDraft: {
    name: "Unterlagen mit Claude vorbereiten",
    description: "Claude schreibt den ersten Entwurf, das Büro prüft ihn.",
    startsOn: false,
    requires: "workDocuments",
    knownTo: "office",
    effects: ["claude"],
    inProgress: true,
  },
  handoverFolder: {
    name: "Abschlussmappe",
    description:
      "Alle Unterlagen zur fertigen Anlage gesammelt für den Kunden.",
    startsOn: false,
    knownTo: "everyone",
    effects: ["customers"],
    inProgress: true,
  },
  stepTemplateEditor: {
    name: "Vorlagen für Schritte ändern",
    description: "Das Büro ändert die Schritt-Vorlagen selbst.",
    startsOn: false,
    knownTo: "office",
    inProgress: true,
  },
});
