/**
 * What the assistant can put below its answer: ways to us, sources of
 * funding, a short form for an Anfrage. Pure, for the server and the browser.
 */
import type { AssistantCard } from "../assistant/events";
import { isObject } from "../platform/inputs";

/** Where a card leads. */
export const WAYS = [
  "pv-konfigurator",
  "energieberater",
  "kontaktformular",
  "montage-buchen",
  "telefon",
  "whatsapp",
] as const;
export type Way = (typeof WAYS)[number];

/** The ways that are pages of the website, without the language in front. */
export const WAY_PATHS: Partial<Record<Way, string>> = {
  "pv-konfigurator": "/pv-konfigurator",
  energieberater: "/energieberater",
  kontaktformular: "/kontakt",
  "montage-buchen": "/contact-us-funnel",
};

export const PHONE = "+43 664 244 87 42";
export const PHONE_LINK = "tel:+436642448742";
export const WHATSAPP_LINK = "https://wa.me/436642448742";

/** Longest texts of the form, in characters. */
export const REQUEST_LIMITS = { concern: 2_000, place: 120 } as const;

export interface FundingSource {
  measure: string;
  agency: string;
  link: string;
  /** "YYYY-MM-DD" */
  asOf: string;
}

export type WebsiteCard =
  | { kind: "way"; way: Way }
  | { kind: "funding"; sources: FundingSource[] }
  | { kind: "request"; concern: string; place: string };

export const cardFor = ({ kind, ...data }: WebsiteCard): AssistantCard => ({
  kind,
  data,
});

const textIn = (value: unknown, maxLength: number): string =>
  typeof value === "string" ? value.trim().slice(0, maxLength) : "";

/** The card behind an event; null if this page does not know it. */
export function readCard({ kind, data }: AssistantCard): WebsiteCard | null {
  switch (kind) {
    case "way": {
      const way = WAYS.find((entry) => entry === data.way);
      return way ? { kind, way } : null;
    }
    case "funding": {
      const sources = (Array.isArray(data.sources) ? data.sources : [])
        .filter(isObject)
        .map((source) => ({
          measure: textIn(source.measure, 200),
          agency: textIn(source.agency, 200),
          link: textIn(source.link, 500),
          asOf: textIn(source.asOf, 10),
        }))
        .filter(({ link }) => /^https?:\/\//i.test(link));
      return sources.length ? { kind, sources } : null;
    }
    case "request":
      return {
        kind,
        concern: textIn(data.concern, REQUEST_LIMITS.concern),
        place: textIn(data.place, REQUEST_LIMITS.place),
      };
    default:
      return null;
  }
}
