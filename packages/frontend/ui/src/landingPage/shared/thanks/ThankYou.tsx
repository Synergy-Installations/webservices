"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import AiLabel from "../ai/AiLabel";
import { HeroZoom } from "../heroes/PageTransitionHero";

const HERO_SRC = "/brand/helden/you-are-the-hero.webp";
const DURATION = 2000;

/**
 * Bestätigungsseite nach dem Absenden des Kontaktformulars bzw. nach dem
 * Buchen einer PV-Montage: „Ja, hat geklappt!“ – mit kurz aufpoppendem
 * Helden („You are the hero“). Texte in `LandingPage.Shared.Thanks`.
 */
export const ThankYou = () => {
  const t = useTranslations("LandingPage.Shared.Thanks");
  const locale = useLocale();
  const [popup, setPopup] = useState(false);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    setPopup(true);
    const id = window.setTimeout(() => setPopup(false), DURATION);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <section className="px-4 pb-16 pt-32 md:pb-24 md:pt-40">
      {popup ? (
        <HeroZoom
          src={HERO_SRC}
          duration={DURATION}
          onSkip={() => setPopup(false)}
          skipLabel={t("skip")}
        />
      ) : null}
      <div className="mx-auto grid max-w-5xl items-center gap-10 md:grid-cols-[1fr_20rem]">
        <div>
          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.2em] text-synergy-light-blue">
            {t("eyebrow")}
          </p>
          <h1 className="mb-3 text-4xl font-black uppercase tracking-wide text-synergy-dark-grey md:text-5xl">
            {t("title")}
          </h1>
          <div className="mb-8 h-1 w-16 bg-synergy-light-blue" />
          <p className="mb-4 text-lg text-synergy-dark-grey">{t("text")}</p>
          <p className="mb-8 text-synergy-dark-grey/80">{t("note")}</p>
          <div className="flex flex-wrap gap-3">
            <Link
              href={`/${locale}`}
              className="btn !rounded-[10px] bg-gradient-to-t from-synergy-light-blue/70 via-synergy-light-blue to-synergy-light-blue/70 text-white hover:from-synergy-light-blue hover:to-synergy-light-blue"
            >
              {t("buttons.home")}
            </Link>
            <Link
              href={`/${locale}/leistungen`}
              className="btn !rounded-[10px] border border-synergy-light-blue bg-white text-synergy-light-blue hover:bg-synergy-light-blue/10"
            >
              {t("buttons.services")}
            </Link>
          </div>
        </div>
        <div className="relative mx-auto w-56 overflow-hidden rounded-3xl shadow-xl ring-4 ring-synergy-light-blue/40 md:w-80">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={HERO_SRC} alt={t("imageAlt")} className="block w-full" />
          <AiLabel />
        </div>
      </div>
    </section>
  );
};

export default ThankYou;
