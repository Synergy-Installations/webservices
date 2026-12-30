import { defineFeatures } from "./definition";

/** „Angebote“ */
export const OFFER_FEATURES = defineFeatures({
  offers: {
    name: "Angebote",
    description:
      "Angebote im Dashboard kalkulieren, freigeben und als PDF verschicken.",
    startsOn: false,
    knownTo: "office",
    effects: ["customers", "mails"],
    inProgress: true,
  },
  offerAiDraft: {
    name: "Angebot mit Claude vorbereiten",
    description:
      "Claude schlägt Texte und Positionen vor. Die Preise rechnet immer das Programm.",
    startsOn: false,
    requires: "offers",
    knownTo: "office",
    effects: ["claude"],
    inProgress: true,
  },
  offerAcceptOnline: {
    name: "Angebot online annehmen",
    description: "Kunden nehmen ihr Angebot im Dashboard an oder lehnen es ab.",
    startsOn: false,
    requires: "offers",
    knownTo: "everyone",
    effects: ["customers"],
    inProgress: true,
  },
  dealers: {
    name: "Partner & Preise",
    description:
      "Händler und Subfirmen mit Ansprechpartner, Warengruppen und Einkaufspreisen. Sieht nur das Büro.",
    startsOn: false,
    knownTo: "office",
    inProgress: true,
  },
  materialRequests: {
    name: "Preise bei Händlern anfragen",
    description:
      "Material bei mehreren Händlern anfragen und die Antworten vergleichen.",
    startsOn: false,
    requires: "dealers",
    knownTo: "office",
    effects: ["mails"],
    inProgress: true,
  },
});
