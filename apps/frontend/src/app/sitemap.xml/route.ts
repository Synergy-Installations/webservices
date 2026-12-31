import { loadAdviser } from "@com.synergy/frontend-backend-dashboard/adviser/adviserStore";
import { loadPricing } from "@com.synergy/frontend-backend-dashboard/billing/pricingStore";
import { SITEMAP } from "./pages";
import { publicRoute } from "../[locale]/api/dashboard/_company";

/**
 * Read for every visit: the Berater and the prices are only in it while
 * there are such pages.
 */
export const dynamic = "force-dynamic";

const SITE = "https://synergie.cc";
const entries = (path: string): string =>
  ["at-AT", "en"]
    .map(
      (locale) => `  <url>
    <loc>${SITE}/${locale}/${path}</loc>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
    <xhtml:link rel="alternate" hreflang="de-AT" href="${SITE}/at-AT/${path}"/>
    <xhtml:link rel="alternate" hreflang="en" href="${SITE}/en/${path}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/at-AT/${path}"/>
  </url>
`
    )
    .join("");

async function handleGet(): Promise<Response> {
  const [adviser, pricing] = await Promise.all([loadAdviser(), loadPricing()]);
  const more = [
    ...(adviser ? [entries("energieberater")] : []),
    ...(pricing ? [entries("preise")] : []),
  ].join("");
  return new Response(SITEMAP.replace("</urlset>", `${more}</urlset>`), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}

export const GET = publicRoute(handleGet);
