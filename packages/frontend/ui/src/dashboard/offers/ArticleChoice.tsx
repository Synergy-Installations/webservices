"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import type { StoredArticle } from "@com.synergy/frontend-backend-dashboard/material/articleStore";
import {
  GOODS_GROUPS,
  GoodsGroup,
  RoofType,
  UNITS,
} from "@com.synergy/frontend-backend-dashboard/material/groups";
import { fitsRoof } from "@com.synergy/frontend-backend-dashboard/offers/calculation";
import { formatCents } from "@com.synergy/frontend-backend-dashboard/platform/money";
import { useT } from "../shared/language/useT";
import { linkClasses } from "../shared/page/classes";
import { ArticleDraft, numberText } from "./calculationDraft";
import { ActionButton, SelectField, TextField } from "./fields";

/** Which articles, and how many. */
export const ArticleChoice = ({
  chosen: choices,
  articles,
  roofType = null,
  errorOf,
  usualOf,
  onChange,
}: {
  chosen: readonly ArticleDraft[];
  articles: readonly StoredArticle[];
  roofType?: RoofType | null;
  errorOf: (articleId: string) => string | undefined;
  /** How many are needed, as long as nobody typed anything. */
  usualOf: (article: StoredArticle) => number | null;
  onChange: (articles: ArticleDraft[]) => void;
}) => {
  const t = useT();
  const [goods, setGoods] = useState("");
  const [showAll, setShowAll] = useState(false);
  const chosen = choices.flatMap((choice) => {
    const article = articles.find(({ _id }) => _id === choice.articleId);
    return article ? [{ choice, article }] : [];
  });
  const usable = articles.filter(
    (article) =>
      article.active &&
      !choices.some(({ articleId }) => articleId === article._id)
  );
  const options = usable.filter(
    (article) =>
      (!goods || article.goodsGroup === goods) &&
      (showAll || fitsRoof(article, roofType))
  );
  const hidden = usable.filter(
    (article) =>
      (!goods || article.goodsGroup === goods) && !fitsRoof(article, roofType)
  ).length;
  const present = new Set<GoodsGroup>(
    articles.filter(({ active }) => active).map(({ goodsGroup }) => goodsGroup)
  );

  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold text-gray-900">{t("Artikel")}</h3>
      {chosen.length > 0 && (
        <ul className="mt-2 divide-y divide-gray-100">
          {chosen.map(({ choice, article }) => {
            const usual = usualOf(article);
            return (
              <li
                key={article._id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5"
              >
                <div className="min-w-0 flex-1 basis-48 text-sm">
                  <p className="break-words text-gray-900">{article.name}</p>
                  <p className="text-gray-600">
                    {t(
                      article.price
                        ? `Einkauf ${formatCents(article.price.cents)}`
                        : "Preis fehlt"
                    )}
                  </p>
                </div>
                <TextField
                  label={t(`Menge von ${article.name}`)}
                  hideLabel
                  numeric
                  className="w-32"
                  unit={t(UNITS[article.unit])}
                  placeholder={numberText(usual)}
                  value={choice.quantity}
                  error={t(errorOf(article._id))}
                  onChange={(quantity) =>
                    onChange(
                      choices.map((entry) =>
                        entry.articleId === article._id
                          ? { ...entry, quantity }
                          : entry
                      )
                    )
                  }
                />
                <ActionButton
                  variant="quiet"
                  icon={Trash2}
                  onClick={() =>
                    onChange(
                      choices.filter(
                        ({ articleId }) => articleId !== article._id
                      )
                    )
                  }
                >
                  <span className="sr-only">
                    {t(`${article.name} entfernen`)}
                  </span>
                </ActionButton>
              </li>
            );
          })}
        </ul>
      )}
      {articles.length ? (
        <div className="mt-2 grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <SelectField
            label={t("Warengruppe")}
            empty={t("Alle")}
            options={t.all(
              Object.fromEntries(
                Object.entries(GOODS_GROUPS).filter(([key]) =>
                  present.has(key as GoodsGroup)
                )
              )
            )}
            value={goods}
            onChange={setGoods}
          />
          <SelectField
            label={t("Artikel dazu")}
            empty={t(options.length ? "Bitte wählen" : "Nichts Passendes da")}
            options={Object.fromEntries(
              options.map(({ _id, name }) => [_id, name])
            )}
            value=""
            onChange={(articleId) =>
              articleId && onChange([...choices, { articleId, quantity: "" }])
            }
          />
          {hidden > 0 && (
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className={`${linkClasses} justify-self-start py-2 text-sm sm:col-span-2`}
            >
              {t(
                showAll
                  ? "Nur zeigen, was zur Dachart passt"
                  : `Auch ${hidden} für andere Dächer zeigen`
              )}
            </button>
          )}
        </div>
      ) : (
        <p className="mt-1 text-sm text-gray-600">
          {t(
            "Es gibt noch keine Artikel. Sie kommen unter „Partner & Preise“ herein."
          )}
        </p>
      )}
    </div>
  );
};

export default ArticleChoice;
