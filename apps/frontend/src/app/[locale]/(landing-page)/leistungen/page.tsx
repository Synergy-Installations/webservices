import type { Metadata } from "next";
import { pageMetadata, servicesJsonLd } from "../seo";
import B2bHero from "@com.synergy/frontend-ui/B2bHero";
import B2bCompetenciesSection from "@com.synergy/frontend-ui/B2bCompetenciesSection";
import HeroLogoCta from "@com.synergy/frontend-ui/HeroLogoCta";
import QualityChecklist from "@com.synergy/frontend-ui/QualityChecklist";
import ServiceWrapper from "@com.synergy/frontend-ui/ServiceWrapper";
import B2bProcessSection from "@com.synergy/frontend-ui/B2bProcessSection";
import ServiceAreas from "../ServiceAreas";

export async function generateMetadata({
  params: { locale },
}: {
  params: { locale: string };
}): Promise<Metadata> {
  return pageMetadata("leistungen", locale, "https://synergie.cc/leistungen");
}

export default function Page({
  params: { locale },
}: {
  params: { locale: string };
}) {
  return (
    <>
      <main className="">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(servicesJsonLd(locale)),
          }}
        />
        <B2bHero />
        <B2bCompetenciesSection />
        <ServiceWrapper />
        {/* Projektfotos, Partner und Bewertungen: jetzt auf /referenzen */}
        <QualityChecklist section="leistungen" hero="synergie-held" />
        <B2bProcessSection />
        <ServiceAreas />
        <HeroLogoCta hero="logo-heldin-rot" className="pt-12" />
        {/* Nur ein Call-to-Action am Ende (W-03) */}
      </main>
    </>
  );
}
