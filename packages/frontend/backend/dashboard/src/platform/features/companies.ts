import { defineFeatures } from "./definition";

/** „Firmen“: areas of their own for other companies. */
export const COMPANY_FEATURES = defineFeatures({
  companies: {
    name: "Eigene Bereiche für Firmen",
    description:
      "Subfirmen und Geschäftskunden bekommen einen eigenen, getrennten Bereich. Wer zu mehreren Firmen gehört, kann oben auf der Seite wechseln.",
    startsOn: false,
    knownTo: "office",
    operatorOnly: true,
  },
  companyAddresses: {
    name: "Eigene Adresse je Firma",
    description:
      "Eine Firma öffnet ihr Dashboard unter ihrem Namen vor synergie.cc oder unter ihrer eigenen Internet-Adresse.",
    startsOn: false,
    requires: "companies",
    knownTo: "office",
    operatorOnly: true,
  },
  companyDashboardDomains: {
    name: "Dashboard unter eigener Domain",
    description:
      "Eine Firma öffnet auch das Dashboard unter ihrer eigenen Internet-Adresse, nicht nur ihre Fragebögen. Der Anmeldedienst Clerk verlangt dafür den Pro-Tarif und einen Betrag je Domain.",
    startsOn: false,
    requires: "companyAddresses",
    knownTo: "office",
    operatorOnly: true,
  },
  supportAccess: {
    name: "Zugang für Hilfe",
    description:
      "Eine Firma kann SYNERGIE für ein paar Tage in ihren Bereich lassen. Jeder Zugriff steht in ihrem Protokoll.",
    startsOn: false,
    requires: "companies",
    knownTo: "office",
    operatorOnly: true,
  },
  operations: {
    name: "Betrieb",
    description:
      "Zählt mit, in welcher Firma etwas nicht geklappt hat und welche Abfragen lange dauern. Nur Zahlen und Namen von Funktionen, nie Inhalte. Nach 30 Tagen ist alles wieder weg.",
    startsOn: false,
    knownTo: "office",
    operatorOnly: true,
  },
});
