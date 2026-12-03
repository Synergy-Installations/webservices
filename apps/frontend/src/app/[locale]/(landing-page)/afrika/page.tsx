import type { Metadata } from "next";
import Link from "next/link";
import { useMessages, useTranslations } from "next-intl";
import { pageMetadata } from "../seo";
import { MamwariDetails, SolarProjects } from "./AfricaBlocks";

export async function generateMetadata({
  params: { locale },
}: {
  params: { locale: string };
}): Promise<Metadata> {
  return pageMetadata("afrika", locale, "https://synergie.cc/afrika");
}

type Item = { title: string; text: string };

/** Farben aus dem Vereinslogo: Sonne, Wasser, Natur, Erde, Herz. */
const VEREIN_COLORS = [
  "border-yellow-400 text-yellow-700",
  "border-sky-500 text-sky-700",
  "border-green-600 text-green-800",
  "border-orange-500 text-orange-700",
  "border-red-500 text-red-700",
];

/**
 * Afrika-Seite: Verein „Synergie Entwicklungs Arbeit“ (Spenden NUR an den
 * Verein) und – klar getrennt, ohne Spendenaufruf – das Unternehmen
 * MaMwaRi Circular Farming Limited. Texte: LandingPage.Shared.Africa
 * Regeln: TASKS_AFRIKA.md (keine erfundenen Zahlen, nie „absetzbar“).
 */
export default function Page({
  params: { locale },
}: {
  params: { locale: string };
}) {
  const t = useTranslations("LandingPage.Shared.Africa");
  const m = (useMessages() as any)?.LandingPage?.Shared?.Africa || {};
  const pillars: Item[] = m.association?.pillars || [];
  const specs: string[] = m.project?.specs || [];
  const trust: Item[] = m.trust || [];

  return (
    <main>
      {/* Hero mit Foto der Schule */}
      <section className="relative flex min-h-[70svh] items-end overflow-hidden pb-16 pt-40">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/afrika/schule-ndola.webp"
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-black/60" aria-hidden="true" />
        <div className="relative mx-auto w-full max-w-6xl px-4 text-white sm:px-6">
          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.2em] text-synergy-light-blue">
            {t("eyebrow")}
          </p>
          <h1 className="text-4xl font-black uppercase tracking-wide md:text-6xl">
            {t("title")}
          </h1>
          <p className="mt-6 max-w-2xl text-lg md:text-xl">{t("lead")}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href="#verein"
              className="btn !rounded-[10px] bg-synergy-light-blue text-white hover:bg-synergy-light-blue/90"
            >
              {t("toAssociation")} ↓
            </a>
            <a
              href="#mamwari"
              className="btn !rounded-[10px] border border-white/70 bg-white/10 text-white backdrop-blur hover:bg-white/20"
            >
              {t("toCompany")} ↓
            </a>
            <a
              href="#solarprojekte"
              className="btn !rounded-[10px] border border-amber-300 bg-amber-400 font-bold text-slate-900 hover:bg-amber-300"
            >
              {t("toProjects")} ↓
            </a>
          </div>
        </div>
      </section>

      {/* Verein */}
      <section
        id="verein"
        className="relative scroll-mt-24 bg-[#0f4a2e] px-4 text-white py-16 sm:px-6"
      >
        {/* Farbband in den Farben Sambias (wie im Spenden-Folder) */}
        <div aria-hidden="true" className="absolute inset-x-0 top-0 flex h-2">
          <span className="flex-[3] bg-[#198901]" />
          <span className="flex-1 bg-[#e01e12]" />
          <span className="flex-1 bg-black" />
          <span className="flex-1 bg-[#ef7e00]" />
        </div>
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-col items-start gap-6 md:flex-row md:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/afrika/logo-verein.png"
              alt={`Logo ${t("association.name")}`}
              width={120}
              height={120}
              className="h-28 w-28 shrink-0 rounded-full bg-white p-1 shadow"
            />
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-400">
                {t("association.badge")}
              </p>
              <h2 className="mt-1 text-3xl font-black text-white md:text-4xl">
                {t("association.name")}
              </h2>
              <p className="mt-2 text-sm text-white/70">
                {t("association.meta")}
              </p>
            </div>
          </div>
          <p className="mt-6 max-w-3xl text-lg text-white/90">
            {t("association.text")}
          </p>

          <h3 className="mt-10 text-xl font-bold text-white">
            {t("association.pillarsTitle")}
          </h3>
          <div className="mt-4 grid gap-4 sm:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(5,minmax(0,1fr))]">
            {pillars.map((p, idx) => (
              <div
                key={p.title}
                className={`rounded-2xl border-t-4 bg-white p-5 shadow-sm ${VEREIN_COLORS[idx % VEREIN_COLORS.length]}`}
              >
                <p className="font-bold">{p.title}</p>
                <p className="mt-1 text-sm text-synergy-dark-grey">{p.text}</p>
              </div>
            ))}
          </div>

          {/* Aktuelles Projekt */}
          <div className="mt-16 grid items-center gap-10 md:grid-cols-[repeat(2,minmax(0,1fr))]">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-400">
                {t("project.eyebrow")}
              </p>
              <h3 className="mt-1 text-3xl font-black text-white">
                {t("project.title")}
              </h3>
              <p className="mt-4 text-lg text-white/90">{t("project.text")}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                {specs.map((s) => (
                  <span
                    key={s}
                    className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-[#0f4a2e]"
                  >
                    {s}
                  </span>
                ))}
              </div>
              <p className="mt-5 inline-block rounded-xl bg-amber-400 px-4 py-2 text-lg font-black text-[#0f4a2e]">
                {t("project.goal")}
              </p>
            </div>
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/afrika/michael-team-schule.webp"
                alt={t("project.photoAlt")}
                width={1020}
                height={459}
                className="w-full rounded-3xl object-cover shadow-lg"
              />
              <figcaption className="mt-2 text-sm text-white/70">
                {t("project.caption")}
              </figcaption>
            </figure>
          </div>

          {/* Spendenkonto – nur Verein */}
          <div className="mt-16 grid items-center gap-8 rounded-3xl border-t-8 border-amber-400 bg-white p-8 text-synergy-dark-grey shadow-lg md:grid-cols-[1fr_auto] md:p-10">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-orange-700">
                {t("donate.eyebrow")}
              </p>
              <h3 className="mt-1 text-3xl font-black text-[#0f4a2e]">
                {t("donate.title")}
              </h3>
              <p className="mt-6 inline-block break-words rounded-xl bg-[#0f4a2e] px-4 py-2 text-2xl font-black tracking-wide text-amber-400 md:text-4xl">
                {t("donate.iban")}
              </p>
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
                <dt className="text-slate-500">{t("donate.recipientLabel")}</dt>
                <dd className="font-bold">{t("donate.recipient")}</dd>
                <dt className="text-slate-500">{t("donate.referenceLabel")}</dt>
                <dd className="font-bold">{t("donate.reference")}</dd>
              </dl>
              <p className="mt-6 max-w-2xl text-sm text-slate-600">
                {t("donate.note")}
              </p>
            </div>
            <figure className="w-52 rounded-2xl border-2 border-[#0f4a2e] bg-white p-3 text-center text-sm font-semibold text-slate-800">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/afrika/spenden-qr.svg"
                alt={t("donate.qrAlt")}
                width={180}
                height={180}
                className="mx-auto h-auto w-full"
              />
              <figcaption className="mt-2">{t("donate.qrHint")}</figcaption>
            </figure>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-[repeat(3,minmax(0,1fr))]">
            {trust.map((item, idx) => (
              <div
                key={item.title}
                className={`rounded-2xl border-l-8 bg-white p-5 ${["border-green-600", "border-sky-500", "border-amber-400"][idx % 3]}`}
              >
                <h4 className="text-lg font-bold text-[#0f4a2e]">
                  {item.title}
                </h4>
                <p className="mt-1 text-synergy-dark-grey">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* MaMwaRi – klar getrennt, keine Spenden */}
      <section
        id="mamwari"
        className="scroll-mt-24 bg-white px-4 py-16 sm:px-6"
      >
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-col items-start gap-6 md:flex-row md:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/afrika/mamwari/logo-mamwari.webp"
              alt={`Logo ${t("company.name")}`}
              width={128}
              height={128}
              className="h-32 w-32 shrink-0 rounded-full bg-white shadow"
            />
            <div>
              <p className="inline-block rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">
                {t("company.badge")}
              </p>
              <h2 className="mt-3 text-3xl font-black text-synergy-dark-grey md:text-4xl">
                {t("company.name")}
              </h2>
            </div>
          </div>
          <p className="mt-4 max-w-3xl text-lg text-synergy-dark-grey">
            {t("company.text")}
          </p>
          <p className="mt-4 max-w-3xl text-synergy-dark-grey">
            {t("company.note")}
          </p>
          <MamwariDetails locale={locale} />
        </div>
      </section>

      {/* Solarkraftwerke in Sambia – Investoren gesucht */}
      <SolarProjects locale={locale} />

      {/* Photovoltaik in Sambia (SYNERGIE GmbH) */}
      <section className="px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-6xl rounded-3xl border border-synergy-light-grey bg-white p-8 md:p-10">
          <h2 className="text-2xl font-black text-synergy-dark-grey md:text-3xl">
            {t("pv.title")}
          </h2>
          <p className="mt-3 max-w-3xl text-lg text-synergy-dark-grey">
            {t("pv.text")}
          </p>
          <Link
            href={`/${locale}/contact-us`}
            className="btn mt-6 !rounded-[10px] bg-synergy-light-blue text-white hover:bg-synergy-light-blue/90"
          >
            {t("pv.button")}
          </Link>
        </div>
      </section>
    </main>
  );
}
