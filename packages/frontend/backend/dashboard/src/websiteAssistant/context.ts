/** What the tools know about the visitor and the website. Server only. */
import { openGoals } from "../adviser/adviserStore";
import type { AdviserProduct } from "../adviser/topics";
import type { FeatureStates } from "../platform/features";
import type { Translate } from "../pvConfigurator/summary";
import { pageAddress, type PageId, pageOf, type WebsiteLocale } from "./pages";

export interface WebsiteContext {
  locale: WebsiteLocale;
  /** The switches at this moment. */
  features: FeatureStates;
  /** The texts of the calculators in the language of the page. */
  texts: (namespace: "PvConfigurator" | "Adviser") => Translate;
}

type Features = Pick<WebsiteContext, "features">;

/** A page whose switch is off does not exist for visitors. */
export const isPageOpen = (id: PageId, { features }: Features): boolean => {
  const { needs } = pageOf(id);
  return !needs || needs.some((key) => features[key].active);
};

/** What the Berater on the website can look at right now. */
export const openProducts = ({ features }: Features): AdviserProduct[] =>
  openGoals(features).filter(
    (goal): goal is AdviserProduct => goal !== "pv" && goal !== "contact"
  );

const PRODUCT_NAMES: Record<AdviserProduct, string> = {
  "heat-pump": "Wärmepumpe",
  storage: "Stromspeicher",
  renovation: "Sanierung",
  tariff: "Stromtarif",
};

/**
 * What Claude gets with every question: language, open page and what is
 * switched on. Lines of our own, nothing a visitor typed.
 */
export function situationOf(
  context: Pick<WebsiteContext, "locale" | "features">,
  page: PageId | null
): string[] {
  const { locale, features } = context;
  const products = openProducts(context).map((key) => PRODUCT_NAMES[key]);
  return [
    `Der Besucher ist auf der ${locale === "en" ? "englischen" : "deutschen"} Seite. Links auf eigene Seiten beginnen hier mit /${locale}, zum Beispiel ${pageAddress("kontakt", locale)}.`,
    ...(page ? [`Vor ihm ist die Seite „${page}“ offen.`] : []),
    isPageOpen("pv-konfigurator", context)
      ? "Der PV-Konfigurator ist verfügbar."
      : "Den PV-Konfigurator gibt es gerade nicht. Biete ihn nicht an.",
    products.length
      ? `Der Energieberater ist verfügbar für: ${products.join(", ")}.`
      : "Den Energieberater gibt es gerade nicht. Biete ihn nicht an.",
    features.fundingInfo.active
      ? "Geprüfte Hinweise zu Förderungen liefert `foerderungen_lesen`."
      : "Zu Förderungen gibt es gerade keine geprüften Hinweise.",
  ];
}
