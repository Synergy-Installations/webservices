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
    requires: "companies",
    knownTo: "everyone",
    effects: ["mails"],
    fields: {
      needsLicence: {
        type: "yesNo",
        label: "Befugnis verlangen",
        help: "Als Vorschlag bei jedem neuen Auftrag. Ohne gültigen Eintrag kann die Subfirma nicht annehmen.",
        standard: true,
      },
      needsInsurance: {
        type: "yesNo",
        label: "Versicherung verlangen",
        standard: true,
      },
      needsCourse: {
        type: "yesNo",
        label: "Kurs oder Schein verlangen",
        standard: false,
      },
      remindDays: {
        type: "number",
        label: "Erinnern, wenn etwas abläuft",
        unit: "Tage vorher",
        min: 1,
        max: 180,
        standard: 30,
      },
      endAfterDays: {
        type: "number",
        label: "Zugang der Subfirma endet von selbst",
        help: "Gezählt ab dem letzten Tag des Auftrags. 0 heißt: nur, wenn jemand ihn beendet.",
        unit: "Tage danach",
        min: 0,
        max: 365,
        standard: 30,
      },
    },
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
