import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { loadAdviser } from "@com.synergy/frontend-backend-dashboard/adviser/adviserStore";
import AdviserPage from "@com.synergy/frontend-ui/adviser/AdviserPage";
import { publicPage } from "../../../../lib/company";
import { pageMetadata } from "../seo";

export async function generateMetadata({
  params: { locale },
}: {
  params: { locale: string };
}): Promise<Metadata> {
  return pageMetadata(
    "energieberater",
    locale,
    "https://synergie.cc/energieberater"
  );
}

/** The switches are read for every visit, never while building. */
export const dynamic = "force-dynamic";

export default async function Page(): Promise<JSX.Element> {
  const adviser = await publicPage(loadAdviser);
  if (!adviser) notFound();
  const t = await getTranslations("LandingPage.Adviser.Page");

  return (
    <section className="relative before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:h-80 before:bg-gradient-to-b before:from-synergy-light-grey/60">
      <div className="mx-auto max-w-6xl px-4 pb-20 pt-32 sm:px-6">
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-synergy-light-blue">
            {t("eyebrow")}
          </p>
          <h1 className="text-2xl font-black uppercase tracking-wide text-synergy-dark-grey sm:text-3xl md:text-4xl">
            {t("title")}
          </h1>
          <div className="mx-auto mb-6 mt-4 h-1 w-16 bg-synergy-light-blue" />
          <p className="text-lg text-synergy-dark-grey">{t("description")}</p>
        </div>
        <AdviserPage
          open={adviser.open}
          rates={adviser.rates}
          funding={adviser.funding}
        />
      </div>
    </section>
  );
}
