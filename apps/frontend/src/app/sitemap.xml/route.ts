import { loadAdviser } from "@com.synergy/frontend-backend-dashboard/adviser/adviserStore";
import { SITEMAP } from "./pages";
import { publicRoute } from "../[locale]/api/dashboard/_company";

/** Read for every visit: the Berater is only in it while it is switched on. */
export const dynamic = "force-dynamic";

const SITE = "https://synergie.cc";
const ADVISER = ["at-AT", "en"]
  .map(
    (locale) => `  <url>
    <loc>${SITE}/${locale}/energieberater</loc>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
    <xhtml:link rel="alternate" hreflang="de-AT" href="${SITE}/at-AT/energieberater"/>
    <xhtml:link rel="alternate" hreflang="en" href="${SITE}/en/energieberater"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/at-AT/energieberater"/>
  </url>
`
  )
  .join("");

async function handleGet(): Promise<Response> {
  const body = (await loadAdviser())
    ? SITEMAP.replace("</urlset>", `${ADVISER}</urlset>`)
    : SITEMAP;
  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}

export const GET = publicRoute(handleGet);
