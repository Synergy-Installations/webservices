import { defineFeatures } from "./definition";

/** „Kunden und Subfirmen“ */
export const PORTAL_FEATURES = defineFeatures({
  companySignUp: {
    name: "Firma selbst anlegen",
    description:
      "Wer ein Konto hat, kann eine eigene Firma anlegen und ihre Leute einladen.",
    startsOn: false,
    requires: "companies",
    knownTo: "everyone",
    operatorOnly: true,
    effects: ["customers"],
    fields: {
      maxPerPerson: {
        type: "number",
        label: "Eine Person darf höchstens",
        unit: "Firmen anlegen",
        min: 1,
        max: 20,
        standard: 2,
      },
      needsRelease: {
        type: "yesNo",
        label: "Neue Firmen erst freigeben",
        help: "Bis dahin kann die Firma nur lesen. Freigeben können Sie bei „Betreiber“ unter „Firmen“.",
        standard: false,
      },
    },
  },
  singleSignOn: {
    name: "Anmelden mit dem Firmenkonto",
    description:
      "Ihre Leute melden sich mit dem Konto an, das sie in der Firma schon haben, zum Beispiel von Microsoft.",
    startsOn: false,
    knownTo: "office",
    inProgress: true,
  },
  guestCompanies: {
    name: "Subfirmen beauftragen",
    description:
      "Sie laden eine ganze Firma in ein Projekt ein. Sie nimmt den Auftrag an und teilt ihre Leute selbst ein.",
    startsOn: false,
    knownTo: "everyone",
    effects: ["mails"],
    inProgress: true,
  },
  settlements: {
    name: "Abrechnung mit Subfirmen",
    description:
      "Eine Subfirma schickt ihre Rechnung im Dashboard. Sie prüfen sie und geben sie frei.",
    startsOn: false,
    requires: "guestCompanies",
    knownTo: "office",
    inProgress: true,
  },
});
