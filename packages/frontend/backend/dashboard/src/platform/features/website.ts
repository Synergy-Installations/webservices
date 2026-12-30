import { defineFeatures } from "./definition";

/** „Website“ */
export const WEBSITE_FEATURES = defineFeatures({
  pvConfigurator: {
    name: "PV-Konfigurator",
    description:
      "Die Seite, auf der Besucher ihre Anlage selbst planen und anfragen.",
    startsOn: true,
    knownTo: "office",
    effects: ["customers"],
  },
  adviser: {
    name: "Berater",
    description:
      "Besucher beantworten ein paar Fragen und bekommen eine erste Einschätzung.",
    startsOn: false,
    knownTo: "office",
    effects: ["customers"],
    inProgress: true,
  },
  adviserHeatPump: {
    name: "Berater: Wärmepumpe",
    description: "Passt eine Wärmepumpe zum Haus?",
    startsOn: false,
    requires: "adviser",
    knownTo: "office",
    effects: ["customers"],
    inProgress: true,
  },
  adviserStorage: {
    name: "Berater: Stromspeicher",
    description: "Lohnt sich ein Speicher, und wie groß soll er sein?",
    startsOn: false,
    requires: "adviser",
    knownTo: "office",
    effects: ["customers"],
    inProgress: true,
  },
  adviserRenovation: {
    name: "Berater: Sanierung",
    description: "Was bringt eine Sanierung, und was kommt zuerst?",
    startsOn: false,
    requires: "adviser",
    knownTo: "office",
    effects: ["customers"],
    inProgress: true,
  },
  adviserTariff: {
    name: "Berater: Stromtarif",
    description: "Welcher Stromtarif passt zum Verbrauch?",
    startsOn: false,
    requires: "adviser",
    knownTo: "office",
    effects: ["customers"],
    inProgress: true,
  },
  fundingInfo: {
    name: "Hinweise zu Förderungen",
    description: "Aktuelle Förderungen mit Quelle und Stand.",
    startsOn: false,
    knownTo: "office",
    effects: ["customers"],
    inProgress: true,
  },
});
