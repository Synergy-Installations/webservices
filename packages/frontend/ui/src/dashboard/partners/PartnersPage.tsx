"use client";

import { useState } from "react";
import { Choice } from "../offers/fields";
import { FeatureGate } from "../platform/FeatureGate";
import { PageShell } from "../shared/page/PageShell";
import { ArticleList } from "./ArticleList";
import { PartnerList } from "./PartnerList";
import { PriceImport } from "./PriceImport";
import { ValuesPage } from "./ValuesPage";
import { useT } from "../shared/language/useT";

const SECTIONS = {
  partners: { label: "Partner", Content: PartnerList },
  articles: { label: "Artikel", Content: ArticleList },
  import: { label: "Preise einlesen", Content: PriceImport },
  values: { label: "Kalkulationswerte", Content: ValuesPage },
} as const;
type SectionKey = keyof typeof SECTIONS;

const LABELS = Object.fromEntries(
  Object.entries(SECTIONS).map(([key, { label }]) => [key, label])
) as Record<SectionKey, string>;

/** „Partner & Preise“: what the calculation of an offer works with. */
export const PartnersPage = () => {
  const t = useT();
  const [open, setOpen] = useState<SectionKey>("partners");
  // A section stays there once opened, so that nothing typed is lost.
  const [visited, setVisited] = useState<SectionKey[]>(["partners"]);
  const show = (key: SectionKey) => {
    setOpen(key);
    setVisited((before) => (before.includes(key) ? before : [...before, key]));
  };
  return (
    <PageShell
      title={t("Partner & Preise")}
      intro={t("Einkaufspreise und Aufschläge sieht nur das Büro.")}
    >
      <FeatureGate
        feature="dealers"
        allowed={(access) => access.canManageOffers}
      >
        <div className="mb-4">
          <Choice
            label={t("Bereich")}
            options={t.all(LABELS)}
            value={open}
            onChange={show}
          />
        </div>
        {(Object.keys(SECTIONS) as SectionKey[]).map((key) => {
          const { Content } = SECTIONS[key];
          return (
            visited.includes(key) && (
              <div key={key} hidden={open !== key}>
                <Content />
              </div>
            )
          );
        })}
      </FeatureGate>
    </PageShell>
  );
};

export default PartnersPage;
