import { useMessages, useTranslations } from "next-intl";

type Column = { title: string; items: string[] };

/** Kleine Strich-Symbole im Stil der Website (türkis). */
const ICONS = [
  // Prozess: Zahnräder/Ablauf
  <svg
    key="p"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-7 w-7"
  >
    <circle cx="5" cy="6" r="2" />
    <circle cx="19" cy="6" r="2" />
    <circle cx="12" cy="18" r="2" />
    <path d="M7 6h10M18 8l-5 8M6 8l5 8" />
  </svg>,
  // Digital: Bildschirm
  <svg
    key="d"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-7 w-7"
  >
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M8 20h8M12 16v4M7 12l3-3 2 2 4-4" />
  </svg>,
  // Dokumentation: Mappe mit Haken
  <svg
    key="m"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-7 w-7"
  >
    <path d="M6 3h9l4 4v14H6z" />
    <path d="M14 3v5h5M9 14l2 2 4-4" />
  </svg>,
];

/**
 * Grafik „So arbeiten wir“ (ersetzt das Digiversum): Prozess, digitale
 * Anwendung und Dokumentation – mit wenigen Worten.
 * Texte: LandingPage.Shared.Workflow
 */
export default function Workflow() {
  const t = useTranslations("LandingPage.Shared.Workflow");
  const columns =
    ((useMessages() as any)?.LandingPage?.Shared?.Workflow
      ?.columns as Column[]) || [];
  if (columns.length === 0) return null;

  return (
    <section className="px-4 py-12 sm:px-6 md:py-16">
      <div className="mx-auto max-w-6xl">
        <div className="mb-12 text-center">
          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.2em] text-synergy-light-blue">
            {t("eyebrow")}
          </p>
          <h2 className="text-3xl font-black uppercase tracking-wide text-synergy-dark-grey md:text-4xl">
            {t("title")}
          </h2>
          <div className="mx-auto mt-4 h-1 w-16 bg-synergy-light-blue" />
        </div>

        <div className="relative">
          {/* Verbindungslinie hinter den drei Kreisen (nur breite Bildschirme) */}
          <div
            className="absolute left-[16%] right-[16%] top-8 hidden h-1 rounded-full bg-gradient-to-r from-synergy-light-blue/30 via-synergy-light-blue to-synergy-light-blue/30 md:block"
            aria-hidden="true"
          />
          <ol className="relative grid gap-10 md:grid-cols-[repeat(3,minmax(0,1fr))]">
            {columns.map((col, i) => (
              <li
                key={col.title}
                className="flex flex-col items-center text-center"
              >
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-synergy-light-blue text-white shadow-lg ring-8 ring-gray-50">
                  {ICONS[i]}
                </div>
                <h3 className="mt-4 text-xl font-bold text-slate-800">
                  {col.title}
                </h3>
                <ul className="mt-4 w-full max-w-xs space-y-2">
                  {col.items.map((item, k) => (
                    <li
                      key={item}
                      className="flex items-center gap-3 rounded-xl border border-synergy-light-grey bg-white px-4 py-2 text-left text-base text-synergy-dark-grey"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-synergy-light-blue/10 text-xs font-bold text-synergy-light-blue">
                        {i === 0 ? k + 1 : "✓"}
                      </span>
                      {item}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
