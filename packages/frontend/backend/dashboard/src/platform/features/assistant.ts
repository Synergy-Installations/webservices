import { defineFeatures, type NumberField } from "./definition";

const dollarsPerMonth = (standard: number): NumberField => ({
  type: "number",
  label: "Höchstens",
  unit: "Dollar im Monat",
  help: "Ungefähr gerechnet. Ist der Betrag erreicht, antwortet er bis zum Monatsende nicht mehr.",
  min: 1,
  max: 1_000,
  standard,
});

/** „Assistent“: Claude to chat with, on the website and in the dashboard. */
export const ASSISTANT_FEATURES = defineFeatures({
  websiteAssistant: {
    name: "Assistent auf der Website",
    description:
      "Besucher stellen Fragen und bekommen gleich eine Antwort von Claude. Ist er aus oder eine Grenze erreicht, erscheint wie bisher der WhatsApp-Knopf.",
    startsOn: false,
    knownTo: "office",
    operatorOnly: true,
    effects: ["customers", "claude"],
    fields: {
      answersPerHour: {
        type: "number",
        label: "Je Besucher höchstens",
        unit: "Antworten in der Stunde",
        min: 1,
        max: 200,
        standard: 20,
      },
      answersPerDay: {
        type: "number",
        label: "Zusammen höchstens",
        unit: "Antworten am Tag",
        min: 1,
        max: 10_000,
        standard: 300,
      },
      dollarsPerMonth: dollarsPerMonth(20),
    },
  },
  dashboardAssistant: {
    name: "Assistent im Dashboard",
    description:
      "Das Büro fragt Claude zu Anfragen und Terminen. Er schlägt nur vor: Geändert wird erst, was jemand mit „Ausführen“ bestätigt.",
    startsOn: false,
    knownTo: "office",
    effects: ["claude"],
    fields: {
      questionsPerDay: {
        type: "number",
        label: "Je Person höchstens",
        unit: "Fragen am Tag",
        min: 1,
        max: 1_000,
        standard: 100,
      },
      dollarsPerMonth: dollarsPerMonth(30),
    },
  },
  dashboardAssistantCrew: {
    name: "Assistent für Montageteams",
    description:
      "Auch Monteure können den Assistenten im Dashboard fragen, zu ihren Terminen und Aufträgen.",
    startsOn: false,
    requires: "dashboardAssistant",
    knownTo: "crew",
    effects: ["claude"],
  },
  dashboardAssistantCustomers: {
    name: "Assistent für Kunden",
    description:
      "Auch Kunden können den Assistenten im Dashboard fragen, zu ihrer eigenen Anfrage.",
    startsOn: false,
    requires: "dashboardAssistant",
    knownTo: "everyone",
    effects: ["customers", "claude"],
  },
  dashboardAssistantPartners: {
    name: "Assistent für Subfirmen",
    description:
      "Auch Subfirmen können den Assistenten im Dashboard fragen, zu den Anfragen, an denen sie beteiligt sind.",
    startsOn: false,
    requires: "dashboardAssistant",
    knownTo: "everyone",
    effects: ["claude"],
  },
  assistantOfficeReads: {
    name: "Das Büro darf Gespräche zu Projekten lesen",
    description:
      "Administratoren lesen, was Mitarbeiter, Kunden und Subfirmen den Assistenten zu einem Projekt fragen. Über dem Eingabefeld steht dann immer „Das Büro kann dieses Gespräch lesen“, und nur was danach geschrieben wird, ist zu sehen. Bei Mitarbeitern kann das als Überwachung gelten: Lassen Sie es vorher prüfen.",
    startsOn: false,
    requires: "dashboardAssistant",
    knownTo: "office",
    effects: ["customers"],
  },
});
