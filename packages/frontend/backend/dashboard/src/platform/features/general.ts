import { defineFeatures } from "./definition";

/** „Allgemein“: what holds for every area. */
export const GENERAL_FEATURES = defineFeatures({
  releaseSecondPerson: {
    name: "Freigabe durch eine zweite Person",
    description:
      "Angebote, Unterlagen und Rechnungen gibt jemand anderer frei als die Person, die sie geschrieben hat.",
    startsOn: false,
    knownTo: "office",
    inEveryPlan: true,
  },
  aiLimit: {
    name: "Obergrenze für Claude",
    description:
      "Ist die Zahl erreicht, schreibt Claude bis zum Monatsende keine Entwürfe mehr und der Assistent im Büro antwortet nicht. Von Hand geht alles weiter.",
    startsOn: true,
    knownTo: "office",
    inEveryPlan: true,
    fields: {
      callsPerMonth: {
        type: "number",
        label: "Höchstens",
        unit: "Aufrufe im Monat",
        min: 1,
        max: 100_000,
        standard: 1000,
      },
    },
  },
});
