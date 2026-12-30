import type { StoredArticle } from "@com.synergy/frontend-backend-dashboard/material/articleStore";
import { ageInDays } from "@com.synergy/frontend-backend-dashboard/platform/provenance";

export interface ArticleFilter {
  search: string;
  goodsGroup: string;
  partnerId: string;
  /** Only prices that are missing or old. */
  onlyOld: boolean;
  withInactive: boolean;
}

export const NO_FILTER: ArticleFilter = {
  search: "",
  goodsGroup: "",
  partnerId: "",
  onlyOld: false,
  withInactive: false,
};

export type PriceState = "ok" | "old" | "assumed" | "missing";

/** What to say next to a price; the most important thing only. */
export function priceState(
  { price }: Pick<StoredArticle, "price">,
  today: string,
  maxAgeDays: number
): PriceState {
  if (!price) return "missing";
  if (ageInDays(price, today) > maxAgeDays) return "old";
  return price.assumed ? "assumed" : "ok";
}

export function filterArticles(
  articles: readonly StoredArticle[],
  filter: ArticleFilter,
  today: string,
  maxAgeDays: number
): StoredArticle[] {
  // Every word has to be there, in any order.
  const words = filter.search.toLowerCase().split(/\s+/).filter(Boolean);
  return articles.filter((article) => {
    if (!article.active && !filter.withInactive) return false;
    if (filter.goodsGroup && article.goodsGroup !== filter.goodsGroup) {
      return false;
    }
    if (filter.partnerId && article.partnerId !== filter.partnerId) {
      return false;
    }
    if (
      filter.onlyOld &&
      !["old", "missing"].includes(priceState(article, today, maxAgeDays))
    ) {
      return false;
    }
    const text = `${article.name} ${article.number}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
