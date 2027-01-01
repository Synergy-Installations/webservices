/**
 * Where in the dashboard someone is, from the address of the page — pure, for
 * the server and the browser. The browser only sends the address; what Claude
 * reads about it are our own words and checked ids.
 */
import { isDocumentId } from "../../platform/inputs";

/** Every page the assistant knows, with its name in the dashboard. */
export const ASSISTANT_PAGES = {
  overview: "Übersicht",
  answers: "Alle Angaben",
  steps: "Schritte",
  offer: "Angebot",
  material: "Material",
  onSite: "Vor Ort",
  messages: "Nachrichten",
  documents: "Dokumente",
  papers: "Unterlagen",
  appointment: "Termin",
  people: "Personen",
  closing: "Abschluss",
  submits: "Alle Anfragen",
  calendar: "Montagekalender",
  teams: "Teams & Anträge",
  offers: "Angebote",
  partners: "Partner & Preise",
  evaluation: "Auswertung",
  weeklyCheck: "Prüfliste",
  settings: "Einstellungen",
  today: "Heute",
  tasks: "Aufgaben",
  waiting: "Warten auf Kunden",
  contacts: "Kontakte",
  payments: "Zahlungen",
  incoming: "Eingangsrechnungen",
  jobs: "Aufträge",
  forms: "Fragebögen",
  templates: "Vorlagen",
  log: "Protokoll",
  notices: "Mitteilungen",
  account: "Mein Konto",
  help: "Hilfe",
  operator: "Betreiber",
  other: "Dashboard",
} as const;
export type AssistantPage = keyof typeof ASSISTANT_PAGES;

/** First part of the address after the Anfrage. */
const IN_SUBMIT: Record<string, AssistantPage> = {
  angaben: "answers",
  steps: "steps",
  angebot: "offer",
  material: "material",
  "vor-ort": "onSite",
  chat: "messages",
  chats: "messages",
  vaults: "documents",
  assets: "documents",
  unterlagen: "papers",
  montagekalender: "appointment",
  members: "people",
  abschluss: "closing",
};

/** First part of the address after /dashboard. */
const OUTSIDE: Record<string, AssistantPage> = {
  "": "submits",
  montagekalender: "calendar",
  angebote: "offers",
  partner: "partners",
  auswertung: "evaluation",
  pruefliste: "weeklyCheck",
  einstellungen: "settings",
  heute: "today",
  aufgaben: "tasks",
  warten: "waiting",
  kontakte: "contacts",
  zahlungen: "payments",
  eingangsrechnungen: "incoming",
  auftraege: "jobs",
  montageteam: "teams",
  frageboegen: "forms",
  vorlagen: "templates",
  protokoll: "log",
  mitteilungen: "notices",
  ich: "account",
  hilfe: "help",
  betreiber: "operator",
};

export interface AssistantPlace {
  page: AssistantPage;
  /** Null outside of an Anfrage. */
  submitId: string | null;
  /** The open step, conversation, folder, contact or questionnaire. */
  itemId: string | null;
}

/** "/dashboard/submits/<id>/steps/<id>/chat", with or without the language. */
export function placeOf(address: unknown): AssistantPlace {
  const path = typeof address === "string" ? address.split(/[?#]/)[0] : "";
  const [, rest] = path.split(/\/dashboard(?=\/|$)/);
  if (rest === undefined) {
    return { page: "other", submitId: null, itemId: null };
  }
  const [area = "", id, tab, itemId] = rest.split("/").filter(Boolean);
  if (area !== "submits" || !isDocumentId(id)) {
    const page = area === "montagekalender" && id ? "teams" : OUTSIDE[area];
    return {
      page: page ?? "other",
      submitId: null,
      itemId: isDocumentId(id) ? id : null,
    };
  }
  return {
    page: tab ? (IN_SUBMIT[tab] ?? "other") : "overview",
    submitId: id,
    itemId: isDocumentId(itemId) ? itemId : null,
  };
}

const ITEM_NAMES: Partial<Record<AssistantPage, string>> = {
  steps: "der Schritt",
  messages: "die Unterhaltung",
  documents: "der Ordner",
  contacts: "der Kontakt",
  forms: "der Fragebogen",
};

/** What Claude is told about it. Ids and our own names only. */
export function situationOf({
  page,
  submitId,
  itemId,
}: AssistantPlace): string[] {
  const item = itemId && ITEM_NAMES[page];
  const inside = item ? `, darin ${item} ${itemId}` : "";
  if (!submitId) {
    return [
      `Offen ist die Seite „${ASSISTANT_PAGES[page]}“${inside}. Es ist keine Anfrage offen.`,
    ];
  }
  return [
    `Offen ist die Anfrage ${submitId}, Reiter „${ASSISTANT_PAGES[page]}“${inside}. „Hier“ und „diese Anfrage“ meinen sie.`,
  ];
}
