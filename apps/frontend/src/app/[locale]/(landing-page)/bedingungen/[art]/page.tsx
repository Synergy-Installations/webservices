import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import {
  LEGAL_KINDS,
  legalKindOf,
} from "@com.synergy/frontend-backend-dashboard/companies/legal";
import { findText } from "@com.synergy/frontend-backend-dashboard/companies/legalStore";
import { formatDay } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import LegalTextBody from "@com.synergy/frontend-ui/companies/LegalTextBody";
import { publicPage } from "../../../../../lib/company";

interface Address {
  params: { locale: string; art: string };
  /** `fassung`: an older version, linked from where somebody accepted it. */
  searchParams: { fassung?: string | string[] };
}

export async function generateMetadata({ params }: Address): Promise<Metadata> {
  const kind = legalKindOf(params.art);
  if (!kind) return {};
  return {
    title: LEGAL_KINDS[kind].title,
    // For companies on the platform, nothing to be found by a search.
    robots: { index: false },
  };
}

/** The switches and texts are read for every visit, never while building. */
export const dynamic = "force-dynamic";

/** The terms of the platform, as the operator published them. In German. */
export default async function Page({
  params,
  searchParams,
}: Address): Promise<JSX.Element> {
  const kind = legalKindOf(params.art);
  const { fassung } = searchParams;
  const version = typeof fassung === "string" ? fassung : undefined;
  const [text, current] = kind
    ? await publicPage(() =>
        Promise.all([findText(kind, version), findText(kind)])
      )
    : [null, null];
  if (!kind || !text) notFound();
  const t = await getTranslations("LandingPage.PlatformTerms");
  const { title, slug } = LEGAL_KINDS[kind];

  return (
    <section className="mx-auto max-w-3xl px-4 pb-20 pt-32 sm:px-6">
      <h1 className="text-2xl font-black text-synergy-dark-grey sm:text-3xl">
        {title}
      </h1>
      <p className="mt-2 text-sm text-gray-600">
        {t("version", { label: text.label, day: formatDay(text.validFrom) })}
      </p>
      {current && current.id !== text.id && (
        <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-gray-900">
          {t("older")}{" "}
          <a
            href={`/${params.locale}/bedingungen/${slug}`}
            className="font-medium underline"
          >
            {t("toCurrent")}
          </a>
        </p>
      )}
      {params.locale === "en" && (
        <p className="mt-4 text-sm text-gray-600">{t("onlyGerman")}</p>
      )}
      <div className="mt-8" lang="de">
        <LegalTextBody
          text={text}
          names={{
            name: t("service"),
            purpose: t("purpose"),
            place: t("place"),
          }}
        />
      </div>
      {text.pdf && (
        <p className="mt-8">
          <a
            href={`/${params.locale}/api/legal/${text.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-800"
          >
            {t("openPdf")}
          </a>
        </p>
      )}
    </section>
  );
}
