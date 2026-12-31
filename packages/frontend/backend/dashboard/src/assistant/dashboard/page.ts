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
};

export interface AssistantPlace {
  page: AssistantPage;
  /** Null outside of an Anfrage. */
  submitId: string | null;
  /** The open step, conversation or folder. */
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
    return { page: page ?? "other", submitId: null, itemId: null };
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
};

/** What Claude is told about it. Ids and our own names only. */
export function situationOf({
  page,
  submitId,
  itemId,
}: AssistantPlace): string[] {
  if (!submitId) {
    return [
      `Offen ist die Seite „${ASSISTANT_PAGES[page]}“. Es ist keine Anfrage offen.`,
    ];
  }
  const item = itemId && ITEM_NAMES[page];
  return [
    `Offen ist die Anfrage ${submitId}, Reiter „${ASSISTANT_PAGES[page]}“${
      item ? `, darin ${item} ${itemId}` : ""
    }. „Hier“ und „diese Anfrage“ meinen sie.`,
  ];
}
