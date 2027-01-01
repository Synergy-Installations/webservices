import { defineFeatures } from "./definition";

/** „Fragebögen“ */
export const FORM_FEATURES = defineFeatures({
  questionnaires: {
    name: "Eigene Fragebögen",
    description:
      "Sie bauen Fragebögen selbst zusammen. Die Antworten kommen als Anfrage herein.",
    startsOn: false,
    knownTo: "office",
    effects: ["customers", "mails"],
    fields: {
      perDay: {
        type: "number",
        label: "Höchstens",
        unit: "Anfragen pro Fragebogen und Tag",
        help: "Schützt vor Missbrauch. Ist die Zahl erreicht, bekommt das Büro eine E-Mail.",
        min: 1,
        max: 5000,
        standard: 100,
      },
      minSeconds: {
        type: "number",
        label: "Frühestens abschicken nach",
        unit: "Sekunden",
        help: "Programme füllen einen Fragebogen in einem Augenblick aus, Menschen nicht.",
        min: 0,
        max: 120,
        standard: 5,
      },
      maxFileMb: {
        type: "number",
        label: "Dateien höchstens",
        unit: "MB groß",
        min: 1,
        max: 100,
        standard: 25,
      },
    },
  },
  questionnaireEmbed: {
    name: "Fragebogen auf Ihrer Website",
    description:
      "Ein Fragebogen lässt sich auf Ihrer eigenen Website einbauen.",
    startsOn: false,
    requires: "questionnaires",
    knownTo: "office",
    effects: ["customers"],
  },
  ownPvConfigurators: {
    name: "Eigene PV-Konfiguratoren",
    description:
      "Eigene Fassungen des PV-Konfigurators mit Ihren Geräten, Preisen und Texten.",
    startsOn: false,
    requires: "questionnaires",
    knownTo: "office",
    effects: ["customers"],
  },
  keepQuestionnaireFiles: {
    name: "Dateien aus dem Fragebogen behalten",
    description:
      "Was jemand im Fragebogen hochlädt, bleibt, solange die Anfrage besteht, und geht mit ihr. Erst einschalten, wenn Verträge und Datenschutztexte das auch sagen. Der Hinweis beim Hochladen und die Datenschutzseite ändern sich von selbst mit. Aus: Was Claude auf der Website ausgelesen hat, wird nach höchstens 30 Tagen gelöscht.",
    startsOn: false,
    knownTo: "office",
    effects: ["customers"],
    inEveryPlan: true,
  },
});
