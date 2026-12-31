import { defineFeatures } from "./definition";

/** „Fragebögen“ */
export const FORM_FEATURES = defineFeatures({
  questionnaires: {
    name: "Eigene Fragebögen",
    description:
      "Sie bauen Fragebögen selbst zusammen. Die Antworten kommen als Anfrage herein.",
    startsOn: false,
    knownTo: "office",
    effects: ["customers"],
    inProgress: true,
  },
  questionnaireEmbed: {
    name: "Fragebogen auf Ihrer Website",
    description:
      "Ein Fragebogen lässt sich auf Ihrer eigenen Website einbauen.",
    startsOn: false,
    requires: "questionnaires",
    knownTo: "office",
    effects: ["customers"],
    inProgress: true,
  },
  ownPvConfigurators: {
    name: "Eigene PV-Konfiguratoren",
    description:
      "Eigene Fassungen des PV-Konfigurators mit Ihren Geräten, Preisen und Texten.",
    startsOn: false,
    knownTo: "office",
    effects: ["customers"],
    inProgress: true,
  },
});
