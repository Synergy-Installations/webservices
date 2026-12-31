/** Tabs of the page of an Anfrage — pure, so it can be tested without React. */
export type SubmitTabKey =
  | "overview"
  | "steps"
  | "offer"
  | "material"
  | "onSite"
  | "messages"
  | "documents"
  | "papers"
  | "appointment"
  | "people";

const TAB_OF_SEGMENT: Record<string, SubmitTabKey> = {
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
};

/**
 * The tab a path belongs to. Only the first part after the id counts:
 * …/steps/<id>/chat belongs to "Schritte". `isExact`: the page of the tab
 * itself, not one below it.
 */
export function activeSubmitTab(path: string | null | undefined): {
  tab: SubmitTabKey;
  isExact: boolean;
} {
  const [, rest = ""] = (path ?? "").split(/\/submits\/[^/?#]+/);
  const segments = rest.split(/[?#]/)[0].split("/").filter(Boolean);
  const tab = segments.length ? TAB_OF_SEGMENT[segments[0]] : "overview";
  return tab
    ? { tab, isExact: segments.length <= 1 }
    : { tab: "overview", isExact: false };
}
