"use client";

import { Package, Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import {
  useGetArticlesQuery,
  useGetPartnersQuery,
} from "@com.synergy/frontend-backend-dashboard/api/prices";
import type { StoredArticle } from "@com.synergy/frontend-backend-dashboard/material/articleStore";
import {
  GOODS_GROUPS,
  UNITS,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { describeProvenance } from "@com.synergy/frontend-backend-dashboard/platform/provenance";
import { useFeatures } from "@com.synergy/frontend-backend-dashboard/platform/useFeatures";
import {
  ActionButton,
  CheckField,
  QueryState,
  SelectField,
  TextField,
} from "../offers/fields";
import { EmptyState } from "../shared/page/EmptyState";
import { StatusBadge } from "../shared/page/StatusBadge";
import { ArticleForm } from "./ArticleForm";
import {
  ArticleFilter,
  filterArticles,
  NO_FILTER,
  priceState,
} from "./articleFilter";
import { useGoodsGroups } from "./useGoodsGroups";
import { useT } from "../shared/language/useT";

/** More rows at once make the page slow; the search finds the rest. */
const PAGE = 50;

/** Everything with a purchase price. */
export const ArticleList = () => {
  const t = useT();
  const query = useGetArticlesQuery();
  const partners = useGetPartnersQuery().data?.data ?? [];
  const { priceMaxAgeDays } = useFeatures().configOf("dealers");
  const articles = query.data?.data;
  const goodsGroups = useGoodsGroups(
    articles?.map(({ goodsGroup }) => goodsGroup)
  );
  const [filter, setFilter] = useState<ArticleFilter>(NO_FILTER);
  const [count, setCount] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const today = todayInVienna();

  const set = <K extends keyof ArticleFilter>(
    field: K,
    value: ArticleFilter[K]
  ) => {
    setFilter((before) => ({ ...before, [field]: value }));
    setCount(PAGE);
  };
  const found = useMemo(
    () => filterArticles(articles ?? [], filter, today, priceMaxAgeDays),
    [articles, filter, today, priceMaxAgeDays]
  );

  if (!articles) {
    return (
      <QueryState
        query={query}
        failed={t("Die Artikel konnten nicht geladen werden.")}
      />
    );
  }
  if (open === "new") {
    return (
      <ArticleForm
        article={null}
        partners={partners}
        onClose={() => setOpen(null)}
      />
    );
  }
  if (!articles.length) {
    return (
      <EmptyState
        icon={Package}
        title={t("Noch keine Artikel")}
        action={
          <ActionButton
            variant="primary"
            icon={Plus}
            onClick={() => setOpen("new")}
          >
            {t("Artikel anlegen")}
          </ActionButton>
        }
      >
        {t("Ganze Preislisten kommen über „Preise einlesen“ herein.")}
      </EmptyState>
    );
  }
  const partnerNames = Object.fromEntries(
    partners.map(({ _id, name }) => [_id, name])
  );
  const old = articles.filter(
    (article) =>
      article.active && priceState(article, today, priceMaxAgeDays) === "old"
  ).length;
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <TextField
          label={t("Suchen")}
          type="search"
          placeholder={t("Bezeichnung oder Nummer")}
          value={filter.search}
          onChange={(value) => set("search", value)}
        />
        <SelectField
          label={t("Warengruppe")}
          empty={t("Alle")}
          options={goodsGroups}
          value={filter.goodsGroup}
          onChange={(value) => set("goodsGroup", value)}
        />
        <SelectField
          label={t("Händler")}
          empty={t("Alle")}
          options={partnerNames}
          value={filter.partnerId}
          onChange={(value) => set("partnerId", value)}
        />
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <ActionButton
          variant="primary"
          icon={Plus}
          onClick={() => setOpen("new")}
        >
          {t("Artikel anlegen")}
        </ActionButton>
        <div className="flex flex-wrap gap-x-6">
          <CheckField
            label={t(
              `Nur alte und fehlende Preise${old ? ` (${old} älter als ${priceMaxAgeDays} Tage)` : ""}`
            )}
            checked={filter.onlyOld}
            onChange={(value) => set("onlyOld", value)}
          />
          {articles.some(({ active }) => !active) && (
            <CheckField
              label={t("Auch stillgelegte")}
              checked={filter.withInactive}
              onChange={(value) => set("withInactive", value)}
            />
          )}
        </div>
      </div>
      <p role="status" className="mb-2 text-sm text-gray-600">
        {t(found.length === 1 ? "1 Artikel" : `${found.length} Artikel`)}
      </p>
      {found.length ? (
        <ul className="flex flex-col gap-2">
          {found.slice(0, count).map((article) => (
            <li key={article._id}>
              {open === article._id ? (
                <ArticleForm
                  article={article}
                  partners={partners}
                  onClose={() => setOpen(null)}
                />
              ) : (
                <ArticleRow
                  article={article}
                  partnerName={
                    article.partnerId ? partnerNames[article.partnerId] : null
                  }
                  today={today}
                  maxAgeDays={priceMaxAgeDays}
                  onEdit={() => setOpen(article._id)}
                />
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={t("Dazu gibt es keinen Artikel.")}>
          {t("Bitte Suche oder Auswahl ändern.")}
        </EmptyState>
      )}
      {found.length > count && (
        <div className="mt-3">
          <ActionButton onClick={() => setCount(count + PAGE)}>
            {t("Weitere anzeigen")}
          </ActionButton>
        </div>
      )}
    </>
  );
};

const ArticleRow = ({
  article,
  partnerName,
  today,
  maxAgeDays,
  onEdit,
}: {
  article: StoredArticle;
  partnerName: string | null | undefined;
  today: string;
  maxAgeDays: number;
  onEdit: () => void;
}) => {
  const t = useT();
  const state = priceState(article, today, maxAgeDays);
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm sm:px-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-sm font-semibold text-gray-900">
            {article.name}
          </h2>
          <p className="break-words text-sm text-gray-600">
            {[
              t(GOODS_GROUPS[article.goodsGroup]),
              partnerName,
              article.number && t(`Nr. ${article.number}`),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <ActionButton
          variant="quiet"
          icon={Pencil}
          className="-my-1"
          onClick={onEdit}
        >
          <span className="max-sm:sr-only">{t("Ändern")}</span>
          <span className="sr-only"> {t(`von ${article.name}`)}</span>
        </ActionButton>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        {article.price && (
          <>
            <span className="font-semibold text-gray-900">
              {formatCents(article.price.cents)}
              <span className="font-normal text-gray-600">
                {t(
                  article.unit === "flat"
                    ? " pauschal"
                    : ` je ${UNITS[article.unit]}`
                )}
              </span>
            </span>
            <span className="text-gray-600">
              {t(describeProvenance(article.price))}
            </span>
          </>
        )}
        {state === "missing" && (
          <StatusBadge tone="warning">{t("Preis fehlt")}</StatusBadge>
        )}
        {state === "old" && (
          <StatusBadge tone="warning">{t("Alter Preis")}</StatusBadge>
        )}
        {!article.active && <StatusBadge>{t("Stillgelegt")}</StatusBadge>}
      </div>
    </div>
  );
};

export default ArticleList;
