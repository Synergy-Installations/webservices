import Link from "next/link";
import { useMessages, useTranslations } from "next-intl";

/*
 * Bausteine der Afrika-Seite: Zeitleiste, MaMwaRi-Farm (Einzugsgebiet,
 * Arealplan) und Solarprojekte für Investoren.
 * Texte: LandingPage.Shared.Africa (mamwariPlus, mamwariTimeline, projects).
 * Regeln: keine Renditezahlen, keine Spendenaufrufe für MaMwaRi,
 * Partner nur mit Rolle (Namen erst nach Freigabe).
 */

type Step = { when: string; title: string; status: "done" | "now" | "next" };
type Fact = { value: string; label: string };
type Zone = { name: string; ha: number };
type Photo = { src: string; caption: string };
type Project = {
  name: string;
  region: string;
  mw: number;
  facts: string[];
  steps: Step[];
  partners: string[];
  missing: string[];
};

/** Farben aus dem MaMwaRi-Logo – abwechselnd verteilt (Rot dezent). */
const MW = {
  green: "bg-green-700 text-white",
  brown: "bg-amber-800 text-white",
  orange: "bg-yellow-400 text-slate-900",
  red: "bg-red-600 text-white",
};
/** Kennzahlen-Kacheln */
const MAMWARI_TILES = [MW.green, MW.brown, MW.orange, MW.red];
/** Bildtexte unter den 6 Fotos */
const MAMWARI_CAPTIONS = [
  MW.green,
  MW.red,
  MW.brown,
  MW.brown,
  MW.orange,
  MW.red,
];
const useAfrica = () =>
  ((useMessages() as any)?.LandingPage?.Shared?.Africa || {}) as any;

/** Zeitleiste: erledigt (Haken), aktuell (pulsierend), geplant (leer). */
export const Timeline = ({
  steps,
  partners,
  missing,
  accent = "blue",
}: {
  steps: Step[];
  partners: string[];
  missing: string[];
  accent?: "blue" | "green" | "mamwari";
}) => {
  const mw = accent === "mamwari";
  // Solar: gelbe Karte → Blöcke in Grün und Schwarz (schwarz mit gelber Schrift)
  const sol = accent === "green";
  const bg =
    accent === "green"
      ? "bg-emerald-600"
      : mw
        ? "bg-green-700"
        : "bg-synergy-light-blue";
  const tx =
    accent === "green"
      ? "text-emerald-700"
      : mw
        ? "text-green-700"
        : "text-synergy-light-blue";
  const t = useTranslations("LandingPage.Shared.Africa.timeline");
  return (
    <div
      className={`mt-8 ${mw ? "rounded-2xl bg-sky-700 p-5 text-white md:p-6" : ""}`}
    >
      <p
        className={`text-xl font-black uppercase tracking-[0.15em] md:text-2xl ${mw ? "text-white" : tx}`}
      >
        📍 {t("title")}
      </p>
      <ol className="mt-4 grid gap-4 md:grid-flow-col md:auto-cols-fr">
        {steps.map((s, i) => (
          <li key={`${s.title}-${i}`} className="relative md:pt-8">
            {/* Linie zwischen den Punkten (breite Bildschirme) */}
            {i < steps.length - 1 ? (
              <span
                aria-hidden="true"
                className={`absolute left-4 top-3 hidden h-1 w-full rounded-full md:block ${s.status === "done" ? bg : mw ? "bg-white/40" : sol ? "bg-neutral-950/30" : "bg-synergy-light-grey"}`}
              />
            ) : null}
            <span
              aria-hidden="true"
              className={`absolute left-0 top-0 hidden h-7 w-7 items-center justify-center rounded-full text-xs font-bold md:flex ${
                s.status === "done"
                  ? `${bg} text-white`
                  : s.status === "now"
                    ? "bg-amber-400 text-slate-900 ring-4 ring-amber-200 animate-pulse"
                    : sol
                      ? "bg-neutral-950 text-amber-300"
                      : "border-2 border-synergy-light-grey bg-white text-slate-400"
              }`}
            >
              {s.status === "done" ? "✓" : i + 1}
            </span>
            <div
              className={`rounded-xl p-3 md:mr-3 ${sol ? "bg-yellow-100" : `border ${s.status === "now" ? "border-amber-300 bg-amber-50" : "border-synergy-light-grey bg-white"}`}`}
            >
              <p
                className={`text-xs font-semibold uppercase tracking-wide ${sol ? "text-slate-600" : "text-slate-500"}`}
              >
                {s.when} ·{" "}
                <span
                  className={
                    s.status === "done"
                      ? tx
                      : s.status === "now"
                        ? sol
                          ? "text-amber-800"
                          : "text-amber-700"
                        : sol
                          ? "text-slate-600"
                          : "text-slate-400"
                  }
                >
                  {t(s.status)}
                </span>
              </p>
              <p
                className={`mt-1 font-bold ${sol ? "text-slate-900" : "text-slate-800"}`}
              >
                {s.title}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 grid gap-4 md:grid-cols-[repeat(2,minmax(0,1fr))]">
        <div
          className={`rounded-xl p-4 ${mw ? "bg-amber-800 text-white" : sol ? "bg-emerald-700 text-white" : "bg-slate-50"}`}
        >
          <p
            className={`text-sm font-bold ${mw || sol ? "text-yellow-300" : "text-slate-800"}`}
          >
            {t("partnersTitle")}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {partners.map((p) => (
              <li
                key={p}
                className={`rounded-full px-3 py-1 text-sm ${mw ? "bg-white/15 font-semibold text-white" : sol ? "bg-emerald-600 font-semibold text-white" : "bg-white text-slate-700 shadow-sm"}`}
              >
                {p}
              </li>
            ))}
          </ul>
          <p
            className={`mt-3 text-xs ${mw || sol ? "text-white/80" : "text-slate-500"}`}
          >
            {t("partnersNote")}
          </p>
        </div>
        <div
          className={`rounded-xl p-4 ${mw ? "bg-yellow-400" : sol ? "bg-emerald-700 text-white" : "bg-amber-50"}`}
        >
          <p
            className={`text-sm font-bold ${mw ? "text-green-800" : sol ? "text-yellow-300" : "text-amber-900"}`}
          >
            {t("missingTitle")}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {missing.map((p) => (
              <li
                key={p}
                className={`rounded-full px-3 py-1 text-sm ${mw ? "bg-yellow-300 font-semibold text-slate-900" : sol ? "bg-emerald-600 font-semibold text-white" : "bg-white text-amber-900 shadow-sm"}`}
              >
                {p}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

/** Schema-Karte des Einzugsgebiets (eigene Grafik, kein Kartenbild). */
const CatchmentMap = ({
  label,
  inner,
  outer,
}: {
  label: string;
  inner: string;
  outer: string;
}) => (
  <svg
    viewBox="0 0 400 400"
    role="img"
    aria-label={label}
    className="h-auto w-full"
  >
    <rect width="400" height="400" rx="24" fill="#eef6ee" />
    {/* Grenze zur DR Kongo (schematisch) */}
    <path
      d="M300 0 C 330 90, 360 130, 330 220 S 370 330, 400 360"
      fill="none"
      stroke="#94a3b8"
      strokeWidth="2"
      strokeDasharray="6 6"
    />
    <text x="372" y="60" textAnchor="end" fontSize="13" fill="#64748b">
      DR Kongo
    </text>
    <text x="250" y="390" textAnchor="middle" fontSize="13" fill="#64748b">
      Sambia
    </text>
    {/* Einzugsgebiet */}
    <circle
      cx="200"
      cy="200"
      r="140"
      fill="#38bdf8"
      fillOpacity="0.15"
      stroke="#f5c518"
      strokeWidth="4"
      strokeDasharray="2 8"
      strokeLinecap="round"
    />
    {/* Unmittelbares Einzugsgebiet (8.000 ha, flächentreu zum Umkreis) */}
    <circle
      cx="200"
      cy="200"
      r="38"
      fill="#22c55e"
      fillOpacity="0.35"
      stroke="#16a34a"
      strokeWidth="2"
    />
    <line
      x1="200"
      y1="200"
      x2="340"
      y2="200"
      stroke="#0f172a"
      strokeWidth="1.5"
      strokeDasharray="4 4"
    />
    <text x="270" y="192" textAnchor="middle" fontSize="13" fill="#0f172a">
      18,6 km
    </text>
    {/* Orte */}
    {[
      { n: "Mufulira", x: 193, y: 135 },
      { n: "Garneton", x: 143, y: 295 },
      { n: "Chambishi", x: 41, y: 210 },
      { n: "Kitwe", x: 168, y: 362 },
    ].map((p) => (
      <g key={p.n}>
        <circle cx={p.x} cy={p.y} r="5" fill="#334155" />
        <text x={p.x + 9} y={p.y + 4} fontSize="14" fill="#334155">
          {p.n}
        </text>
      </g>
    ))}
    {/* Farm */}
    <rect x="190" y="190" width="20" height="20" rx="4" fill="#f59e0b" />
    <text
      x="200"
      y="232"
      textAnchor="middle"
      fontSize="14"
      fontWeight="700"
      fill="#92400e"
    >
      MaMwaRi
    </text>
    {/* Legende */}
    <g fontSize="12" fill="#334155">
      <circle cx="24" cy="24" r="7" fill="#22c55e" fillOpacity="0.5" />
      <text x="38" y="28">
        {inner}
      </text>
      <circle
        cx="24"
        cy="46"
        r="7"
        fill="#38bdf8"
        fillOpacity="0.25"
        stroke="#f5c518"
        strokeWidth="2"
      />
      <text x="38" y="50">
        {outer}
      </text>
    </g>
  </svg>
);

/** MaMwaRi: Kennzahlen, Einzugsgebiet, Arealplan, Zeitleiste. */
export const MamwariDetails = ({ locale }: { locale: string }) => {
  const t = useTranslations("LandingPage.Shared.Africa.mamwariPlus");
  const a = useAfrica();
  const m = a.mamwariPlus || {};
  const facts: Fact[] = m.facts || [];
  const zones: Zone[] = m.zones || [];
  const max = Math.max(...zones.map((z) => z.ha), 1);
  const tl = a.mamwariTimeline || {};
  const photos: Photo[] = m.photos || [];

  return (
    <div className="mt-10">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-synergy-light-blue">
        {t("eyebrow")}
      </p>
      <h3 className="mt-1 text-2xl font-black text-synergy-dark-grey md:text-3xl">
        {t("title")}
      </h3>
      <p className="mt-3 max-w-3xl text-lg text-synergy-dark-grey">
        {t("lead")}
      </p>

      <div className="mt-6 grid gap-4 grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
        {facts.map((f, idx) => (
          <div
            key={f.label}
            className={`rounded-2xl p-5 shadow ${MAMWARI_TILES[idx % MAMWARI_TILES.length]}`}
          >
            <p className="text-2xl font-black md:text-3xl">{f.value}</p>
            <p className="mt-1 text-sm opacity-90">{f.label}</p>
          </div>
        ))}
      </div>

      {/* Permakultur – Herzstück der Farm */}
      <div className="mt-6 flex flex-col gap-2 rounded-2xl bg-sky-700 p-5 text-white md:flex-row md:items-center md:gap-6">
        <p className="shrink-0 text-xl font-black text-yellow-300">
          🌱 {t("permaTitle")}
        </p>
        <p>{t("permaText")}</p>
      </div>

      {/* Fotos von Farm und Region */}
      <div className="mt-6 grid gap-4 grid-cols-[repeat(2,minmax(0,1fr))] md:grid-cols-[repeat(3,minmax(0,1fr))]">
        {photos.map((p, idx) => (
          <figure
            key={p.src}
            className="flex flex-col overflow-hidden rounded-2xl border border-synergy-light-grey bg-white"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.src}
              alt={p.caption}
              loading="lazy"
              className="aspect-[4/3] w-full object-cover"
            />
            <figcaption
              className={`flex-1 px-3 py-2 text-sm font-semibold ${MAMWARI_CAPTIONS[idx % MAMWARI_CAPTIONS.length]}`}
            >
              {p.caption}
            </figcaption>
          </figure>
        ))}
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-[repeat(2,minmax(0,1fr))]">
        <figure className="rounded-2xl bg-green-700 p-5 text-white">
          <p className="text-xl font-black text-yellow-300">
            {t("catchmentTitle")}
          </p>
          <p className="mt-1 text-sm text-white/90">{t("catchmentText")}</p>
          <div className="mx-auto mt-4 max-w-sm">
            <CatchmentMap
              label={t("catchmentText")}
              inner={t("legendInner")}
              outer={t("legendOuter")}
            />
          </div>
          <figcaption className="mt-2 text-xs text-white/70">
            {t("mapCredit")}
          </figcaption>
        </figure>

        <div className="rounded-2xl bg-amber-800 p-5 text-white">
          <p className="text-xl font-black text-yellow-300">{t("areaTitle")}</p>
          <p className="mt-1 text-sm text-white/90">{t("areaText")}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/afrika/mamwari/arealplan.webp"
            alt={t("areaImageAlt")}
            loading="lazy"
            className="mt-4 w-full rounded-xl"
          />
          <ul className="mt-4 space-y-3">
            {zones.map((z) => (
              <li key={z.name}>
                <div className="flex justify-between text-sm">
                  <span>{z.name}</span>
                  <span className="font-bold">
                    {z.ha.toLocaleString(locale === "en" ? "en" : "de-AT")} ha
                  </span>
                </div>
                <div className="mt-1 h-3 rounded-full bg-amber-950/60">
                  <div
                    className="h-3 rounded-full bg-yellow-300"
                    style={{ width: `${Math.max((z.ha / max) * 100, 3)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-white/90">💧 {t("boreholes")}</p>
          <p className="mt-1 text-sm text-white/90">🏠 {t("hqNote")}</p>
        </div>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-[repeat(2,minmax(0,1fr))]">
        <div className="rounded-2xl bg-yellow-400 p-5 text-slate-900">
          <p className="text-xl font-black text-green-800">
            {t("productsTitle")}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {(m.products || []).map((p: string, idx: number) => (
              <li
                key={p}
                className="rounded-full bg-yellow-300 px-3 py-1 text-sm font-semibold text-slate-900"
              >
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl bg-green-700 p-5 text-white">
          <p className="text-xl font-black text-yellow-300">
            {t("energyTitle")}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {(m.energy || []).map((p: string) => (
              <li
                key={p}
                className="rounded-full bg-white/15 px-3 py-1 text-sm font-semibold text-white"
              >
                {p}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <Timeline
        accent="mamwari"
        steps={tl.steps || []}
        partners={tl.partners || []}
        missing={tl.missing || []}
      />

      <Link
        href={`/${locale}/kontakt`}
        className="btn mt-8 !rounded-[10px] bg-red-600 text-white hover:bg-red-700"
      >
        {t("cta")} →
      </Link>
    </div>
  );
};

/** Solarkraftwerke in Sambia – kompakt für Investoren. */
export const SolarProjects = ({ locale }: { locale: string }) => {
  const t = useTranslations("LandingPage.Shared.Africa.projects");
  const p = useAfrica().projects || {};
  const totals: Fact[] = p.totals || [];
  const items: Project[] = p.items || [];
  const max = Math.max(...items.map((i) => i.mw), 1);

  return (
    <section
      id="solarprojekte"
      className="relative scroll-mt-24 bg-neutral-950 px-4 py-16 text-white sm:px-6"
    >
      {/* SYNERGIE-Farbband oben */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 flex h-2">
        <span className="flex-1 bg-emerald-500" />
        <span className="flex-1 bg-amber-400" />
      </div>
      <div className="mx-auto max-w-6xl">
        {/* Titelbild (Visualisierung) mit Überschrift */}
        <div className="relative overflow-hidden rounded-3xl shadow-lg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/afrika/mamwari/solar-sambia-1.webp"
            alt={t("imageAlt")}
            loading="lazy"
            className="h-72 w-full object-cover md:h-96"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-6 text-white md:p-10">
            <p className="inline-block rounded-full bg-amber-400 px-3 py-1 text-sm font-bold text-slate-900">
              {t("eyebrow")}
            </p>
            <h2 className="mt-3 text-3xl font-black md:text-5xl">
              {t("title")}
            </h2>
          </div>
          <p className="absolute right-3 top-3 rounded bg-black/40 px-2 py-0.5 text-[10px] text-white/80">
            {t("imageNote")}
          </p>
        </div>
        <p className="mt-6 max-w-3xl text-lg text-white/85">{t("lead")}</p>

        <div className="mt-8 grid gap-4 grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
          {totals.map((f) => (
            <div key={f.label} className="rounded-2xl bg-emerald-700 p-5">
              <p className="text-2xl font-black text-amber-300 md:text-3xl">
                {f.value}
              </p>
              <p className="mt-1 text-sm text-white/80">{f.label}</p>
            </div>
          ))}
        </div>

        {/* Balkengrafik Leistung */}
        <div className="mt-8 grid items-center gap-6 md:grid-cols-[2fr_1fr]">
          <div className="rounded-2xl bg-neutral-800 p-5">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-300">
              {t("chartTitle")}
            </p>
            <ul className="mt-4 space-y-3">
              {items.map((i) => (
                <li
                  key={i.name}
                  className="grid grid-cols-[6.5rem_1fr] items-center gap-3"
                >
                  <span className="font-bold">{i.name}</span>
                  <div className="flex items-center gap-3">
                    <div
                      className="h-6 rounded-full bg-amber-400"
                      style={{ width: `${Math.max((i.mw / max) * 100, 6)}%` }}
                    />
                    <span className="shrink-0 font-bold text-amber-300">
                      {i.mw}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/afrika/mamwari/solar-sambia-2.webp"
            alt={t("imageAlt")}
            loading="lazy"
            className="hidden h-full max-h-64 w-full rounded-2xl object-cover shadow md:block"
          />
        </div>

        {/* Projektkarten mit Zeitleiste */}
        <div className="mt-8 space-y-6">
          {items.map((i) => (
            <article
              key={i.name}
              className="rounded-3xl border-l-8 border-emerald-600 bg-amber-400 p-6 text-synergy-dark-grey md:p-8"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-2xl font-black text-slate-900">
                  {i.name} · {i.mw} MWac
                </h3>
                <p className="text-sm font-semibold text-slate-800">
                  📍 {i.region}
                </p>
              </div>
              <ul className="mt-4 flex flex-wrap gap-2">
                {i.facts.map((f) => (
                  <li
                    key={f}
                    className="rounded-full bg-neutral-950 px-3 py-1 text-sm font-semibold text-amber-300"
                  >
                    {f}
                  </li>
                ))}
              </ul>
              <Timeline
                accent="green"
                steps={i.steps}
                partners={i.partners}
                missing={i.missing}
              />
            </article>
          ))}
        </div>

        <p className="mt-6 text-xs text-white/60">{t("disclaimer")}</p>
        <Link
          href={`/${locale}/kontakt`}
          className="btn mt-6 !rounded-[10px] bg-amber-400 font-bold text-slate-900 hover:bg-amber-300"
        >
          {t("cta")} →
        </Link>
      </div>
    </section>
  );
};
