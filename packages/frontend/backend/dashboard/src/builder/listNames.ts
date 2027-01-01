/**
 * What the entries of the lists are called in the program, for the
 * Änderungsprotokoll and the settings page. The pages themselves have the
 * same names (test: ui/src/dashboard/builder/__tests__/listNames.test.ts).
 */
import type { ListKey } from "./lists";

export const ENTRY_NAMES: Record<ListKey, Record<string, string>> = {
  menu: {
    today: "Heute",
    submits: "Alle Anfragen",
    tasks: "Aufgaben",
    offers: "Angebote",
    waiting: "Warten auf Kunden",
    contacts: "Kontakte",
    calendar: "Montagekalender",
    teams: "Teams & Anträge",
    teamSignup: "Als Montageteam registrieren",
    companySignUp: "Eigene Firma anlegen",
    jobs: "Aufträge",
    customerProjects: "Projekte bei anderen Firmen",
    incomingInvoices: "Eingangsrechnungen",
    payments: "Zahlungen",
    partners: "Partner & Preise",
    funding: "Förderungen",
    questionnaires: "Fragebögen",
    evaluation: "Auswertung",
    weeklyCheck: "Prüfliste",
    auditLog: "Änderungsprotokoll",
    settings: "Einstellungen",
    operator: "Betreiber",
  },
  tabs: {
    overview: "Übersicht",
    steps: "Schritte",
    offer: "Angebot",
    material: "Material",
    onSite: "Vor Ort",
    messages: "Nachrichten",
    documents: "Dokumente",
    papers: "Unterlagen",
    appointment: "Termin",
    people: "Personen",
  },
  home: {
    start: "So geht’s los",
    jobs: "Angebotene Aufträge",
    myTasks: "Meine Aufgaben",
    unread: "Ungelesene Nachrichten",
    appointments: "Nächste Termine",
    waiting: "Wartet auf Sie",
    quiet: "Lange nichts passiert",
    accessRequests: "Anträge auf Zugriff",
    teamApplications: "Montageteam-Anträge",
    status: "Zahlen nach Status",
    submits: "Alle Anfragen",
  },
};

export const entryName = (list: ListKey, key: string): string =>
  ENTRY_NAMES[list][key] ?? key;
