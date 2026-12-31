import { defineFeatures } from "./definition";

/** „Allgemein“: what holds for every area. */
export const GENERAL_FEATURES = defineFeatures({
  releaseSecondPerson: {
    name: "Freigabe durch eine zweite Person",
    description:
      "Angebote, Unterlagen und Rechnungen gibt jemand anderer frei als die Person, die sie geschrieben hat.",
    startsOn: false,
    knownTo: "office",
  },
  companies: {
    name: "Eigene Bereiche für Firmen",
    description:
      "Subfirmen und Geschäftskunden bekommen einen eigenen, getrennten Bereich. Wer zu mehreren Firmen gehört, kann oben auf der Seite wechseln.",
    startsOn: false,
    knownTo: "office",
    operatorOnly: true,
  },
  aiLimit: {
    name: "Obergrenze für Claude",
    description:
      "Ist die Zahl erreicht, schreibt Claude bis zum Monatsende keine Entwürfe mehr. Von Hand geht alles weiter.",
    startsOn: true,
    knownTo: "office",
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
