import type { Metadata } from "next";
import { pageMetadata, servicesJsonLd } from "../seo";
import B2bHero from "@com.synergy/frontend-ui/B2bHero";
import B2bCompetenciesSection from "@com.synergy/frontend-ui/B2bCompetenciesSection";
import HeroLogoCta from "@com.synergy/frontend-ui/HeroLogoCta";
import QualityChecklist from "@com.synergy/frontend-ui/QualityChecklist";
import ServiceWrapper from "@com.synergy/frontend-ui/ServiceWrapper";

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
        {/* Digiversum vorerst ausgeblendet (W-12) */}
        <HeroLogoCta hero="logo-heldin-rot" className="pt-12" />
        {/* Nur ein Call-to-Action am Ende (W-03) */}
      </main>
    </>
  );
}
