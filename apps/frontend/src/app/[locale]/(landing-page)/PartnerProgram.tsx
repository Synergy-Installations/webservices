import Link from "next/link";
import { useLocale, useMessages, useTranslations } from "next-intl";

type Stat = { value: string; label: string };
type Perk = { title: string; text: string };

/**
 * Partnerprogramm (Lockvogel für Firmenkunden): Zahlen, Vorteile inkl.
 * Rabattaktionen aus der Partnerbroschüre. Texte: LandingPage.Shared.PartnerProgram
 */
export default function PartnerProgram() {
  const t = useTranslations("LandingPage.Shared.PartnerProgram");
  const locale = useLocale();
  const m = (useMessages() as any)?.LandingPage?.Shared?.PartnerProgram || {};
  const stats: Stat[] = m.stats || [];
  const perks: Perk[] = m.perks || [];

  return (
    <section className="px-4 py-12 sm:px-6 md:py-16">
      {/* Firmenfarben: Dunkelgrau + Hellblau, kein Gelb (Afrika-Design bleibt getrennt) */}
      <div
        className="mx-auto max-w-6xl overflow-hidden rounded-3xl border-2 border-synergy-light-blue bg-white shadow-xl"
        data-aos="fade-up"
      >
        <div className="bg-synergy-dark-grey p-8 text-white md:p-12">
          <p className="inline-block rounded-full bg-synergy-light-blue px-3 py-1 text-sm font-bold uppercase tracking-wider text-synergy-dark-grey">
            {t("eyebrow")}
          </p>
          <h2 className="mt-4 text-3xl font-black md:text-5xl">{t("title")}</h2>
          <p className="mt-4 max-w-2xl text-lg text-white/80">{t("lead")}</p>

          <div className="mt-8 grid gap-4 grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
            {stats.map((s) => (
              <div
                key={s.label}
                className="rounded-2xl border-l-4 border-synergy-light-blue bg-white/10 p-5"
              >
                <p className="text-3xl font-black text-synergy-light-blue md:text-4xl">
                  {s.value}
                </p>
                <p className="mt-1 text-sm text-white/80">{s.label}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="p-8 md:p-12">
          <div className="grid gap-4 md:grid-cols-[repeat(3,minmax(0,1fr))]">
            {perks.map((p) => (
              <div
                key={p.title}
                className="rounded-2xl border-t-4 border-synergy-light-blue bg-slate-50 p-5"
              >
                <p className="text-lg font-bold text-synergy-dark-grey">
                  <span className="text-synergy-light-blue">✓</span> {p.title}
                </p>
                <p className="mt-1 text-synergy-dark-grey/80">{p.text}</p>
              </div>
            ))}
          </div>

          <Link
            href={`/${locale}/kontakt`}
            className="btn mt-8 !rounded-[10px] bg-synergy-light-blue font-bold text-white hover:bg-synergy-light-blue/90"
          >
            {t("cta")} →
          </Link>
        </div>
      </div>
    </section>
  );
}
