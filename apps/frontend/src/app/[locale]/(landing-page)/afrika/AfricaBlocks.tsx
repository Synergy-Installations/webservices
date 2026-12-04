import Link from "next/link";
import { useMessages, useTranslations } from "next-intl";

/*
 * Bausteine der Afrika-Seite: Zeitleiste, MaMwaRi-Farm (Einzugsgebiet,
 * Arealplan) und Solarprojekte für Investoren.
 * Texte: LandingPage.Shared.Africa (mamwariPlus, mamwariTimeline, projects).
 * Regeln: keine Renditezahlen, keine Spendenaufrufe für MaMwaRi,
 * Partner nur mit Rolle (Namen erst nach Freigabe).
 *
 * Design: ruhige, helle (MaMwaRi) bzw. dunkle (Solar) Kästen; Farbe nur als
 * schmal zulaufender Balken oben und in den Überschriften.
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

/** Farben aus dem MaMwaRi-Logo (+ Blau): Balkenfarbe und Überschrift. */
type Accent = { bar: string; text: string };
const MW: Record<string, Accent> = {
  green: { bar: "#15803d", text: "text-green-700" },
  brown: { bar: "#92400e", text: "text-amber-800" },
  orange: { bar: "#f59e0b", text: "text-amber-700" },
  red: { bar: "#dc2626", text: "text-red-700" },
  blue: { bar: "#0369a1", text: "text-sky-700" },
};
/** Solar: nur Grün und Gelb auf Schwarz. */
const SOL_GREEN = "#10b981";
const SOL_YELLOW = "#fbbf24";

/** Kennzahlen-Kacheln */
const MAMWARI_TILES = [MW.green, MW.brown, MW.orange, MW.red];
/** Bildtexte unter den 6 Fotos */
const MAMWARI_CAPTIONS = [
  MW.green,
  MW.red,
  MW.brown,
  MW.orange,
  MW.blue,
  MW.green,
];

/** Farbiger Balken oben, links kräftig und nach rechts schmäler werdend. */
const Taper = ({ color, thick }: { color: string; thick?: boolean }) => (
  <span
    aria-hidden="true"
    className={`absolute inset-x-0 top-0 ${thick ? "h-3" : "h-2"}`}
    style={{
      background: color,
      clipPath: "polygon(0 0, 100% 0, 100% 25%, 0 100%)",
    }}
  />
);

/**
 * MaMwaRi-Rahmen: Farbe unten und rechts – unten von links nach rechts,
 * rechts von oben nach unten stärker werdend. Inhalt mit runden Ecken.
 */
const Framed = ({
  color,
  thick,
  small,
  className = "",
  inner = "",
  children,
}: {
  color: string;
  thick?: boolean;
  small?: boolean;
  className?: string;
  inner?: string;
  children: React.ReactNode;
}) => {
  const w = thick ? 12 : 8;
  return (
    <div
      className={`relative overflow-hidden ${small ? "rounded-xl" : "rounded-2xl"} ${className}`}
      style={{ paddingRight: w, paddingBottom: w }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0"
        style={{
          height: w,
          background: color,
          clipPath: "polygon(0 80%, 100% 0, 100% 100%, 0 100%)",
        }}
      />
      <span
        aria-hidden="true"
        className="absolute inset-y-0 right-0"
        style={{
          width: w,
          background: color,
          clipPath: "polygon(80% 0, 100% 0, 100% 100%, 0 100%)",
        }}
      />
      <div
        className={`relative h-full overflow-hidden border border-slate-200 bg-slate-50 ${small ? "rounded-xl" : "rounded-2xl"} ${inner}`}
      >
        {children}
      </div>
    </div>
  );
};

/** Heller Kasten (MaMwaRi) im farbigen Rahmen. */
const Card = ({
  accent,
  className = "",
  inner = "",
  children,
  thick,
}: {
  accent: Accent;
  className?: string;
  inner?: string;
  children: React.ReactNode;
  thick?: boolean;
}) => (
  <Framed
    color={accent.bar}
    thick={thick}
    className={className}
    inner={`px-5 pb-4 pt-4 ${inner}`}
  >
    {children}
  </Framed>
);

const useAfrica = () =>
  ((useMessages() as any)?.LandingPage?.Shared?.Africa || {}) as any;

/** Zeitleiste: erledigt (Haken), aktuell (pulsierend), geplant (leer). */
export const Timeline = ({
  steps,
  partners,
  missing,
  accent,
}: {
  steps: Step[];
  partners: string[];
  missing: string[];
  accent: "solar" | "mamwari";
}) => {
  const sol = accent === "solar";
  const t = useTranslations("LandingPage.Shared.Africa.timeline");

  const done = sol ? "bg-emerald-500" : "bg-green-700";
  const doneText = sol ? "text-emerald-400" : "text-green-700";
  const box = sol
    ? "border-white/10 bg-neutral-800"
    : "border-slate-200 bg-white";
  const pill = sol
    ? "border border-white/10 bg-white/5 text-white/85"
    : "border border-slate-200 bg-white text-slate-700";

  const list = (items: string[]) => (
    <ul className="mt-2 flex flex-wrap gap-2">
      {items.map((p) => (
        <li key={p} className={`rounded-full px-3 py-1 text-sm ${pill}`}>
          {p}
        </li>
      ))}
    </ul>
  );

  const SideBox = ({
    color,
    children,
  }: {
    color: string;
    children: React.ReactNode;
  }) =>
    sol ? (
      <div
        className={`relative overflow-hidden rounded-xl border px-4 pb-3 pt-4 ${box}`}
      >
        <Taper color={color} />
        {children}
      </div>
    ) : (
      <Framed color={color} small inner="px-4 pb-3 pt-3">
        {children}
      </Framed>
    );

  const inner = (
    <>
      <p
        className={`text-lg font-bold uppercase tracking-[0.15em] md:text-xl ${sol ? "text-emerald-400" : "text-sky-700"}`}
      >
        📍 {t("title")}
      </p>
      <ol className="mt-4 grid gap-3 md:grid-flow-col md:auto-cols-fr">
        {steps.map((s, i) => (
          <li key={`${s.title}-${i}`} className="relative md:pt-8">
            {/* Linie zwischen den Punkten (breite Bildschirme) */}
            {i < steps.length - 1 ? (
              <span
                aria-hidden="true"
                className={`absolute left-4 top-3 hidden h-0.5 w-full md:block ${s.status === "done" ? done : sol ? "bg-white/15" : "bg-slate-300"}`}
              />
            ) : null}
            <span
              aria-hidden="true"
              className={`absolute left-0 top-0 hidden h-7 w-7 items-center justify-center rounded-full text-xs font-bold md:flex ${
                s.status === "done"
                  ? `${done} text-white`
                  : s.status === "now"
                    ? "bg-amber-400 text-slate-900 ring-4 ring-amber-200/60 animate-pulse"
                    : sol
                      ? "border border-white/30 bg-neutral-900 text-white/60"
                      : "border border-slate-300 bg-white text-slate-500"
              }`}
            >
              {s.status === "done" ? "✓" : i + 1}
            </span>
            <div className={`rounded-xl border p-3 md:mr-3 ${box}`}>
              <p
                className={`text-xs font-medium uppercase tracking-wide ${sol ? "text-white/60" : "text-slate-500"}`}
              >
                {s.when} ·{" "}
                <span
                  className={
                    s.status === "done"
                      ? doneText
                      : s.status === "now"
                        ? sol
                          ? "text-amber-300"
                          : "text-amber-700"
                        : ""
                  }
                >
                  {t(s.status)}
                </span>
              </p>
              <p
                className={`mt-1 font-semibold ${sol ? "text-white" : "text-slate-800"}`}
              >
                {s.title}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 grid gap-4 md:grid-cols-[repeat(2,minmax(0,1fr))]">
        <SideBox color={sol ? SOL_GREEN : MW.brown.bar}>
          <p
            className={`text-sm font-bold ${sol ? "text-emerald-400" : MW.brown.text}`}
          >
            {t("partnersTitle")}
          </p>
          {list(partners)}
          <p
            className={`mt-3 text-xs ${sol ? "text-white/60" : "text-slate-500"}`}
          >
            {t("partnersNote")}
          </p>
        </SideBox>
        <SideBox color={sol ? SOL_YELLOW : MW.orange.bar}>
          <p
            className={`text-sm font-bold ${sol ? "text-amber-300" : MW.orange.text}`}
          >
            {t("missingTitle")}
          </p>
          {list(missing)}
        </SideBox>
      </div>
    </>
  );

  // MaMwaRi: „Wo wir stehen“ als eigener Kasten mit kräftigem blauen Balken
  return sol ? (
    <div className="mt-8">{inner}</div>
  ) : (
    <Card accent={MW.blue} thick className="mt-8">
      {inner}
    </Card>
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
  const pill =
    "rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-700";

  return (
    <div className="mt-10">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-green-700">
        {t("eyebrow")}
      </p>
      <h3 className="mt-1 text-2xl font-bold text-synergy-dark-grey md:text-3xl">
        {t("title")}
      </h3>
      <p className="mt-3 max-w-3xl text-lg text-synergy-dark-grey">
        {t("lead")}
      </p>

      <div className="mt-6 grid gap-4 grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
        {facts.map((f, idx) => {
          const c = MAMWARI_TILES[idx % MAMWARI_TILES.length];
          return (
            <Card key={f.label} accent={c}>
              <p className={`text-xl font-bold md:text-2xl ${c.text}`}>
                {f.value}
              </p>
              <p className="mt-1 text-sm text-slate-600">{f.label}</p>
            </Card>
          );
        })}
      </div>

      {/* Permakultur – Herzstück der Farm */}
      <Card
        accent={MW.blue}
        className="mt-6"
        inner="flex flex-col gap-2 md:flex-row md:items-center md:gap-6"
      >
        <p className={`shrink-0 text-lg font-bold ${MW.blue.text}`}>
          🌱 {t("permaTitle")}
        </p>
        <p className="text-slate-700">{t("permaText")}</p>
      </Card>

      {/* Fotos von Farm und Region */}
      <div className="mt-6 grid gap-4 grid-cols-[repeat(2,minmax(0,1fr))] md:grid-cols-[repeat(3,minmax(0,1fr))]">
        {photos.map((p, idx) => (
          <Framed
            key={p.src}
            color={MAMWARI_CAPTIONS[idx % MAMWARI_CAPTIONS.length].bar}
          >
            <figure className="flex h-full flex-col">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.src}
                alt={p.caption}
                loading="lazy"
                className="aspect-[4/3] w-full object-cover"
              />
              <figcaption className="flex-1 px-4 py-2 text-sm text-slate-700">
                {p.caption}
              </figcaption>
            </figure>
          </Framed>
        ))}
      </div>

      <div className="mt-8 grid gap-6 md:grid-cols-[repeat(2,minmax(0,1fr))]">
        <Card accent={MW.green}>
          <figure>
            <p className={`text-lg font-bold ${MW.green.text}`}>
              {t("catchmentTitle")}
            </p>
            <p className="mt-1 text-sm text-slate-600">{t("catchmentText")}</p>
            <div className="mx-auto mt-4 max-w-sm">
              <CatchmentMap
                label={t("catchmentText")}
                inner={t("legendInner")}
                outer={t("legendOuter")}
              />
            </div>
            <figcaption className="mt-2 text-xs text-slate-500">
              {t("mapCredit")}
            </figcaption>
          </figure>
        </Card>

        <Card accent={MW.brown}>
          <p className={`text-lg font-bold ${MW.brown.text}`}>
            {t("areaTitle")}
          </p>
          <p className="mt-1 text-sm text-slate-600">{t("areaText")}</p>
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
                <div className="flex justify-between text-sm text-slate-700">
                  <span>{z.name}</span>
                  <span className="font-semibold">
                    {z.ha.toLocaleString(locale === "en" ? "en" : "de-AT")} ha
                  </span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-200">
                  <div
                    className="h-1.5 rounded-full bg-amber-700"
                    style={{ width: `${Math.max((z.ha / max) * 100, 3)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-slate-600">💧 {t("boreholes")}</p>
          <p className="mt-1 text-sm text-slate-600">🏠 {t("hqNote")}</p>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-[repeat(2,minmax(0,1fr))]">
        <Card accent={MW.orange}>
          <p className={`text-lg font-bold ${MW.orange.text}`}>
            {t("productsTitle")}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {(m.products || []).map((p: string) => (
              <li key={p} className={pill}>
                {p}
              </li>
            ))}
          </ul>
        </Card>
        <Card accent={MW.green}>
          <p className={`text-lg font-bold ${MW.green.text}`}>
            {t("energyTitle")}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {(m.energy || []).map((p: string) => (
              <li key={p} className={pill}>
                {p}
              </li>
            ))}
          </ul>
        </Card>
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
  const panel =
    "relative overflow-hidden rounded-2xl border border-white/10 bg-neutral-900";

  return (
    <section
      id="solarprojekte"
      className="relative scroll-mt-24 bg-neutral-950 px-4 py-12 text-white sm:px-6 md:py-16"
    >
      {/* Farbband oben */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 flex h-1.5">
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
            <p className="inline-block rounded-full border border-amber-400/60 bg-black/40 px-3 py-1 text-sm font-semibold text-amber-300">
              {t("eyebrow")}
            </p>
            <h2 className="mt-3 text-3xl font-bold md:text-5xl">
              {t("title")}
            </h2>
          </div>
          <p className="absolute right-3 top-3 rounded bg-black/40 px-2 py-0.5 text-[10px] text-white/80">
            {t("imageNote")}
          </p>
        </div>
        <p className="mt-6 max-w-3xl text-lg text-white/85">{t("lead")}</p>

        <div className="mt-8 grid gap-4 grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
          {totals.map((f, idx) => (
            <div key={f.label} className={`${panel} px-5 pb-4 pt-5`}>
              <Taper color={idx % 2 ? SOL_YELLOW : SOL_GREEN} />
              <p className="text-xl font-bold text-amber-300 md:text-2xl">
                {f.value}
              </p>
              <p className="mt-1 text-sm text-white/70">{f.label}</p>
            </div>
          ))}
        </div>

        {/* Balkengrafik Leistung */}
        <div className="mt-8 grid items-center gap-6 md:grid-cols-[2fr_1fr]">
          <div className={`${panel} px-5 pb-4 pt-5`}>
            <Taper color={SOL_GREEN} />
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-400">
              {t("chartTitle")}
            </p>
            <ul className="mt-4 space-y-4">
              {items.map((i) => (
                <li
                  key={i.name}
                  className="grid grid-cols-[6.5rem_1fr] items-center gap-3"
                >
                  <span className="font-semibold">{i.name}</span>
                  <div className="flex items-center gap-3">
                    <div
                      className="h-2 rounded-full bg-amber-400"
                      style={{ width: `${Math.max((i.mw / max) * 100, 6)}%` }}
                    />
                    <span className="shrink-0 font-semibold text-amber-300">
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
          {items.map((i, idx) => (
            <article
              key={i.name}
              className={`${panel} rounded-3xl px-5 pb-5 pt-6 md:px-6 md:pt-7`}
            >
              <Taper color={idx % 2 ? SOL_YELLOW : SOL_GREEN} thick />
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-2xl font-bold text-white">
                  {i.name} · <span className="text-amber-300">{i.mw} MWac</span>
                </h3>
                <p className="text-sm text-white/60">📍 {i.region}</p>
              </div>
              <ul className="mt-4 flex flex-wrap gap-2">
                {i.facts.map((f) => (
                  <li
                    key={f}
                    className="rounded-full border border-amber-400/40 px-3 py-1 text-sm text-amber-200"
                  >
                    {f}
                  </li>
                ))}
              </ul>
              <Timeline
                accent="solar"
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
