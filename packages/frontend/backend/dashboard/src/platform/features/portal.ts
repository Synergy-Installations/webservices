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
      withoutPlanDays: {
        type: "number",
        label: "So lange geht es ohne Paket",
        help: "Zählt nur, wenn „Abos und Abrechnung“ eingeschaltet ist und es ein sichtbares Paket gibt. So lange gelten die Grenzen des günstigsten Pakets, danach kann die Firma nur noch lesen. Mehr Zeit geben Sie einer Firma bei „Betreiber“ unter „Firmen“.",
        unit: "Tage",
        min: 1,
        max: 365,
        standard: 14,
      },
    },
  },
  singleSignOn: {
    name: "Anmelden mit dem Firmenkonto",
    description:
      "Ihre Leute melden sich mit dem Konto an, das sie in der Firma schon haben, zum Beispiel von Microsoft.",
    startsOn: false,
    requires: "companies",
    knownTo: "office",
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
  customerView: {
    name: "Startseite für Kunden",
    description:
      "Kunden sehen in ihrem Projekt zuerst, wo es steht, was als Nächstes kommt und was sie tun sollen.",
    startsOn: false,
    knownTo: "everyone",
    effects: ["customers"],
    fields: {
      showState: {
        type: "yesNo",
        label: "Wo das Projekt steht",
        standard: true,
      },
      showNext: {
        type: "yesNo",
        label: "Was als Nächstes kommt",
        standard: true,
      },
      showNeeds: {
        type: "yesNo",
        label: "Was der Kunde tun soll",
        help: "Zum Beispiel ein Angebot beantworten oder eine Nachricht lesen.",
        standard: true,
      },
      showAppointment: {
        type: "yesNo",
        label: "Nächster Termin",
        standard: true,
      },
      showContact: {
        type: "yesNo",
        label: "Ansprechperson",
        standard: true,
      },
      showDocuments: {
        type: "yesNo",
        label: "Unterlagen",
        standard: true,
      },
      showMessages: {
        type: "yesNo",
        label: "Nachrichten",
        standard: true,
      },
    },
  },
  businessCustomers: {
    name: "Projekte bei anderen Firmen",
    description:
      "Für Bauträger und Hausverwaltungen: alle Projekte, in denen Ihre Firma der Kunde ist, an einem Ort. Eigene Leute dürfen mitlesen und freigeben.",
    startsOn: false,
    requires: "companies",
    knownTo: "everyone",
    effects: ["customers"],
    fields: {
      twoFromEuros: {
        type: "number",
        label: "Zwei Personen geben frei ab",
        help: "Gilt für Angebote (brutto). 0 heißt: eine Person genügt. Zusatzleistungen haben hier keinen Betrag, für sie braucht es dann immer zwei.",
        unit: "€",
        min: 0,
        max: 10_000_000,
        standard: 0,
      },
    },
  },
  personalProfile: {
    name: "Persönliche Angaben",
    description:
      "Alle ändern ihren Namen, ihre Telefonnummer, ihr Bild und ihre Sprache selbst.",
    startsOn: false,
    knownTo: "everyone",
  },
  personalCalendar: {
    name: "Kalender-Link für jede Person",
    description:
      "Alle sehen ihre eigenen Termine auch im Kalender am Handy oder Computer.",
    startsOn: false,
    knownTo: "everyone",
  },
  settlements: {
    name: "Abrechnung mit Subfirmen",
    description:
      "Eine Subfirma schickt ihre Rechnung im Dashboard. Sie prüfen sie und geben sie frei.",
    startsOn: false,
    requires: "guestCompanies",
    knownTo: "office",
    effects: ["mails"],
  },
});
