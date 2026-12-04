import { useMessages, useTranslations } from "next-intl";

type Group = { title: string; items: string[] };

/**
 * Kompakte Übersicht „Was wir machen – und wo“: Leistungen, Anlagen,
 * Untergründe und Regionen. Hilft Kunden beim Überblick und Google/KI-Suchen
 * beim Finden (alle Bundesländer, Deutschland, Europa, Sambia).
 * Texte: LandingPage.Shared.ServiceAreas
 */
export default function ServiceAreas() {
  const t = useTranslations("LandingPage.Shared.ServiceAreas");
  const messages = useMessages();
  const groups =
    ((messages as any)?.LandingPage?.Shared?.ServiceAreas?.groups as Group[]) ||
    [];
  if (groups.length === 0) return null;

  return (
    <section className="px-4 py-12 sm:px-6 md:py-16">
      <div className="mx-auto max-w-6xl">
        <div className="mb-10 text-center">
          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.2em] text-synergy-light-blue">
            {t("eyebrow")}
          </p>
          <h2 className="text-3xl font-black uppercase tracking-wide text-synergy-dark-grey md:text-4xl">
            {t("title")}
          </h2>
          <div className="mx-auto mt-4 h-1 w-16 bg-synergy-light-blue" />
        </div>
        <div className="grid gap-6 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
          {groups.map((group) => (
            <div
              key={group.title}
              className="rounded-2xl border border-synergy-light-grey bg-white p-6"
            >
              <h3 className="mb-3 text-xl font-bold text-slate-800">
                {group.title}
              </h3>
              <ul className="flex flex-wrap gap-2">
                {group.items.map((item) => (
                  <li
                    key={item}
                    className="rounded-full bg-synergy-light-blue/10 px-3 py-1 text-sm font-semibold text-slate-700"
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
