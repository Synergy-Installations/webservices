import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { pageMetadata } from "../seo";
import ProjectGallery from "@com.synergy/frontend-ui/ProjectGallery";
import B2bPartnersSection from "@com.synergy/frontend-ui/B2bPartnersSection";
import B2bTestimonialSection from "@com.synergy/frontend-ui/B2bTestimonialSection";
import HeroLogoCta from "@com.synergy/frontend-ui/HeroLogoCta";
import SiteVideo from "@com.synergy/frontend-ui/SiteVideo";

export async function generateMetadata({
  params: { locale },
}: {
  params: { locale: string };
}): Promise<Metadata> {
  return pageMetadata("referenzen", locale, "https://synergie.cc/referenzen");
}

/** Referenzen: Projektfotos, Partnerlogos und Kundenstimmen gebündelt (W-05). */
export default function Page() {
  const t = useTranslations("LandingPage.Shared.References");
  return (
    <main>
      <section className="px-4 pb-4 pt-32 text-center md:pt-40">
        <p className="mb-2 text-sm font-semibold uppercase tracking-[0.2em] text-synergy-light-blue">
          {t("eyebrow")}
        </p>
        <h1 className="text-4xl font-black uppercase tracking-wide text-synergy-dark-grey md:text-5xl">
          {t("title")}
        </h1>
        <div className="mx-auto mt-4 h-1 w-16 bg-synergy-light-blue" />
        <p className="mx-auto mt-6 max-w-2xl text-lg text-synergy-dark-grey">
          {t("text")}
        </p>
        <SiteVideo
          src="/brand/videos/baustelle-kottulinsky.mp4"
          poster="/brand/projekte/umsetzung.webp"
          label={t("videoLabel")}
          className="mx-auto mt-10 aspect-video max-w-4xl"
        />
      </section>
      <ProjectGallery />
      <B2bPartnersSection />
      <B2bTestimonialSection />
      <HeroLogoCta hero="logo-held-rot" className="pt-12 pb-16" />
    </main>
  );
}
