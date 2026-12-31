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
  companyClosing: {
    name: "Firma schließen",
    description:
      "Administratoren einer Firma beantragen, dass sie geschlossen wird. Nach einer Bedenkzeit löschen Sie die Daten auf der Seite der Firma, nie von selbst. Rechnungen bleiben, solange sie aufbewahrt werden müssen.",
    startsOn: false,
    requires: "companies",
    knownTo: "office",
    operatorOnly: true,
    effects: ["mails"],
    fields: {
      days: {
        type: "number",
        label: "So lange kann es die Firma zurücknehmen",
        help: "Gilt für neue Anträge. Vorher lässt sich nichts löschen.",
        unit: "Tage",
        standard: 30,
        min: 7,
        max: 90,
      },
    },
  },
  accountDeletion: {
    name: "Eigenes Konto löschen",
    description:
      "Jede Person kann in ihren persönlichen Einstellungen ihr Konto löschen. Für Apps in den Stores von Apple und Google ist das vorgeschrieben.",
    startsOn: false,
    knownTo: "everyone",
    operatorOnly: true,
    effects: ["mails"],
  },
  helpPages: {
    name: "Hilfeseiten",
    description:
      "Kurze Anleitungen im Dashboard, für jede Person nur, was sie betrifft. Neben den Überschriften führt ein Fragezeichen zur passenden Seite.",
    startsOn: false,
    knownTo: "everyone",
    operatorOnly: true,
  },
  helpRequests: {
    name: "Fragen an SYNERGIE",
    description:
      "Leute aus anderen Firmen schreiben Ihnen aus dem Dashboard. Mitgeschickt werden die Seite, die Firma und der letzte Fehlercode, nie Inhalte. Sie antworten unter „Betreiber“ bei „Hilfe“.",
    startsOn: false,
    requires: "companies",
    knownTo: "everyone",
    operatorOnly: true,
    effects: ["mails"],
  },
  news: {
    name: "Was ist neu",
    description:
      "Eine Liste mit Neuigkeiten für alle, die im Dashboard arbeiten. Sie schreiben sie unter „Betreiber“ bei „Neuigkeiten“.",
    startsOn: false,
    knownTo: "everyone",
    operatorOnly: true,
  },
});
