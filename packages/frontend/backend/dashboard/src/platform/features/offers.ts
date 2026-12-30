import { defineFeatures } from "./definition";

/** „Angebote“ */
export const OFFER_FEATURES = defineFeatures({
  offers: {
    name: "Angebote",
    description:
      "Angebote im Dashboard kalkulieren, freigeben und als PDF verschicken.",
    startsOn: false,
    // Customers read their offers in the dashboard.
    knownTo: "everyone",
    effects: ["customers", "mails"],
    fields: {
      validDays: {
        type: "number",
        label: "Gültig",
        unit: "Tage",
        min: 1,
        max: 365,
        standard: 30,
      },
      tolerancePercent: {
        type: "number",
        label: "Spielraum bei Richtwerten",
        unit: "%",
        min: 1,
        max: 50,
        standard: 15,
        help: "Steht auf dem Angebot: „unverbindlich, ± … %“.",
      },
    },
  },
  offerAiDraft: {
    name: "Angebot mit Claude vorbereiten",
    description:
      "Claude schlägt Texte und Positionen vor. Die Preise rechnet immer das Programm.",
    startsOn: false,
    requires: "offers",
    knownTo: "office",
    effects: ["claude"],
  },
  offerAcceptOnline: {
    name: "Angebot online annehmen",
    description: "Kunden nehmen ihr Angebot im Dashboard an oder lehnen es ab.",
    startsOn: false,
    requires: "offers",
    knownTo: "everyone",
    effects: ["customers"],
  },
  dealers: {
    name: "Partner & Preise",
    description:
      "Händler und Subfirmen mit Ansprechpartner, Warengruppen und Einkaufspreisen. Sieht nur das Büro.",
    startsOn: false,
    knownTo: "office",
    fields: {
      priceMaxAgeDays: {
        type: "number",
        label: "Preise als alt anzeigen nach",
        unit: "Tagen",
        min: 1,
        max: 1000,
        standard: 180,
      },
    },
  },
  materialRequests: {
    name: "Preise bei Händlern anfragen",
    description:
      "Material bei mehreren Händlern anfragen und die Antworten vergleichen.",
    startsOn: false,
    requires: "dealers",
    knownTo: "office",
    effects: ["mails"],
  },
});
