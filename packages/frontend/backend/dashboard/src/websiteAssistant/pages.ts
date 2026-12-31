/**
 * The pages of the website the assistant knows, and what a visitor reads on
 * them. Only what is really shown: the translation files also hold texts of
 * pages that are switched off. Pure.
 */
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import type { FeatureKey } from "../platform/features";
import { visibleText } from "./pageText";

export type WebsiteLocale = "at-AT" | "en";

/** The language of the page; German for everything we do not know. */
export const readLocale = (value: unknown): WebsiteLocale =>
  value === "en" ? "en" : "at-AT";

interface WebsitePage {
  /** Without the language in front. */
  path: string;
  /** Older addresses of the same page. */
  aliases?: readonly string[];
  /** For Claude: what is on it. */
  about: string;
  /** Places in the translation file, below `LandingPage`. */
  parts: readonly string[];
  /** The switches it needs; one of them is enough. */
  needs?: readonly FeatureKey[];
}

export const WEBSITE_PAGES = {
  start: {
    path: "/",
    about:
      "Überblick: Leistungen, für wen, wo, Vorteile, Partnerprogramm und viele häufige Fragen mit Antworten",
    parts: [
      "Home.BentoGridHero.title",
      "Home.BentoGridHero.subtitle",
      "Home.BentoGridHero.servicesCard",
      "Home.BentoGridHero.productsCard",
      "Home.BentoGridHero.locationsCard",
      "Home.FeatureSteps.title",
      "Home.FeatureSteps.steps",
      "Shared.Quality.home",
      "Home.FeatureAdvantages.title",
      "Home.FeatureAdvantages.buttons",
      "Home.FeatureAdvantages.blueBoxes",
      "Shared.PartnerProgram",
      "Shared.Faq",
    ],
  },
  leistungen: {
    path: "/leistungen",
    aliases: ["/services", "/b2b"],
    about:
      "Alle Leistungen im Einzelnen: Beratung und Engineering, Umsetzung, Anlagenservice, dazu Ablauf, Untergründe, Einzugsgebiet",
    parts: [
      "B2B.Hero",
      "B2B.Competencies.title",
      "B2B.Competencies.items",
      "B2B.Services",
      "Shared.Quality.leistungen",
      "Shared.PartnerProgram",
      "Shared.Workflow",
      "Shared.ServiceAreas",
    ],
  },
  referenzen: {
    path: "/referenzen",
    about: "Projekte, Marken, die verbaut werden, und einige Firmenkunden",
    parts: [
      "Shared.References",
      "B2B.Projects.title",
      "B2B.Projects.items",
      "B2B.Partners.title",
      "B2B.Partners.seoText",
      "B2B.Partners.logos",
      "B2B.Partners.moreNames",
      "B2B.Clients.title",
      "B2B.Clients.logos",
    ],
  },
  "ueber-uns": {
    path: "/ueber-uns",
    aliases: ["/about-us"],
    about: "Wer SYNERGIE ist, Geschäftsführer, Ausbildung und Erfahrung",
    parts: [
      "About.Hero.title",
      "About.Story.title",
      "About.Story.paragraphs",
      "About.Story.expertiseTitle",
      "About.Story.expertise",
      "Shared.Quality.about",
      "About.CTA",
    ],
  },
  afrika: {
    path: "/afrika",
    about:
      "Der gemeinnützige Verein mit Spendenkonto und, davon getrennt, die Unternehmen und Solarprojekte in Sambia",
    parts: [
      "Shared.Africa.title",
      "Shared.Africa.lead",
      "Shared.Africa.association",
      "Shared.Africa.project",
      "Shared.Africa.donate",
      "Shared.Africa.trust",
      "Shared.Africa.company",
      "Shared.Africa.pv",
      "Shared.Africa.mamwariPlus",
      "Shared.Africa.mamwariTimeline",
      "Shared.Africa.projects",
    ],
  },
  kontakt: {
    path: "/kontakt",
    aliases: ["/contact-us"],
    about: "Kontakt und wie es nach einer Anfrage weitergeht",
    parts: ["ContactUs.Header", "Shared.Quality.contact"],
  },
  "montage-buchen": {
    path: "/contact-us-funnel",
    about:
      "Der ausführliche Fragebogen für Betriebe, die eine PV-Montage beauftragen wollen, mit Unterlagen zum Hochladen",
    parts: ["ContactUs.Funnel.Header"],
  },
  "pv-konfigurator": {
    path: "/pv-konfigurator",
    about:
      "Photovoltaik selbst planen, mit Ertrag und Richtwert für den Preis, und wie dort gerechnet wird",
    parts: [
      "PvConfigurator.Page",
      "PvConfigurator.method",
      "PvConfigurator.price.note",
    ],
    needs: ["pvConfigurator"],
  },
  energieberater: {
    path: "/energieberater",
    about:
      "Erste Einschätzung zu Wärmepumpe, Stromspeicher, Sanierung oder Stromtarif",
    parts: ["Adviser.Page", "Adviser.topics", "Adviser.result.noGuarantee"],
    needs: [
      "adviserHeatPump",
      "adviserStorage",
      "adviserRenovation",
      "adviserTariff",
    ],
  },
  impressum: {
    path: "/impressum",
    about: "Firmendaten, Firmenbuch, Gewerbe, Aufsicht",
    parts: ["Legal.Impressum"],
  },
  datenschutz: {
    path: "/datenschutz",
    about: "Was mit Daten geschieht, Rechte, eingesetzte Dienste",
    parts: ["Legal.Datenschutz"],
  },
  nutzungsbedingungen: {
    path: "/nutzungsbedingungen",
    about: "Bedingungen für die Nutzung der Website",
    parts: ["Legal.Nutzungsbedingungen"],
  },
} as const satisfies Record<string, WebsitePage>;

export type PageId = keyof typeof WEBSITE_PAGES;
export const PAGE_IDS = Object.keys(WEBSITE_PAGES) as PageId[];

export const pageOf = (id: PageId): WebsitePage => WEBSITE_PAGES[id];

/** "/en/kontakt" */
export const pageAddress = (id: PageId, locale: WebsiteLocale): string => {
  const { path } = pageOf(id);
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
};

/** The page behind an address of the browser; null if we do not know it. */
export function pageAt(address: unknown): PageId | null {
  if (typeof address !== "string") return null;
  const path =
    address
      .replace(/[?#].*$/, "")
      .replace(/^\/(?:at-AT|en)(?=\/|$)/, "")
      .replace(/\/+$/, "") || "/";
  return (
    PAGE_IDS.find((id) => {
      const page = pageOf(id);
      return page.path === path || page.aliases?.includes(path);
    }) ?? null
  );
}

/** Everything a visitor reads on the page, in the language of the website. */
export const readPage = (id: PageId, locale: WebsiteLocale): string =>
  visibleText(
    (locale === "en" ? english : german).LandingPage,
    pageOf(id).parts
  );
