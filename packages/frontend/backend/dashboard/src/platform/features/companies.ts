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
  legalDocuments: {
    name: "Rechtliches für Firmen",
    description:
      "Sie hinterlegen AGB, Vertrag zur Auftragsverarbeitung, Datenschutz und die Liste der Dienste. Firmen lesen sie und stimmen neuen Fassungen zu. Ohne AGB und Vertrag lassen sich Abos nicht einschalten.",
    startsOn: false,
    requires: "companies",
    knownTo: "office",
    operatorOnly: true,
    effects: ["mails"],
    fields: {
      tellByMail: {
        type: "yesNo",
        label: "Firmen bei einer neuen Fassung eine E-Mail schicken",
        help: "Nein heißt: Ihre Administratoren sehen es nur im Dashboard.",
        standard: true,
      },
    },
  },
  dataExport: {
    name: "Daten mitnehmen",
    description:
      "Administratoren jeder Firma holen sich alle Daten ihrer Firma als Pakete, auch wenn sie nur noch lesen darf oder geschlossen ist.",
    startsOn: false,
    knownTo: "office",
    operatorOnly: true,
    effects: ["mails"],
    fields: {
      days: {
        type: "number",
        label: "So lange lassen sich die Pakete holen",
        help: "Danach werden sie gelöscht. Die Firma kann neue anfordern.",
        unit: "Tage",
        standard: 7,
        min: 1,
        max: 30,
      },
    },
  },
});
