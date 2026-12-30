import Partner from "@com.synergy/frontend-backend-dashboard/models/partner";
import {
  ArticleInput,
  parseArticle,
  parsePurchasePrice,
  PurchasePrice,
} from "@com.synergy/frontend-backend-dashboard/material/article";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { TENANT_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { refuse } from "../partners/_prices";

export const DUPLICATE_NUMBER = {
  number: "Diese Artikelnummer gibt es bei diesem Händler schon.",
};

/**
 * `{ …article, price: { amount, source, assumed, asOf } | null }`. Without a
 * price the old one stays: a price only changes, it never disappears.
 */
export async function readArticleBody(
  body: unknown
): Promise<
  { article: ArticleInput; price: PurchasePrice | null } | { error: Response }
> {
  const parsed = parseArticle(body);
  const typed = isObject(body) && isObject(body.price) ? body.price : null;
  const price = typed ? parsePurchasePrice(typed) : null;
  const errors = {
    ...("errors" in parsed ? parsed.errors : {}),
    ...(price && "error" in price ? { price: price.error } : {}),
  };
  if ("errors" in parsed || Object.keys(errors).length) {
    return { error: refuse(errors) };
  }
  if (
    parsed.value.partnerId &&
    !(await Partner.exists({
      _id: parsed.value.partnerId,
      tenantId: TENANT_ID,
    }))
  ) {
    return {
      error: refuse({
        partnerId: "Bitte einen Partner aus der Liste wählen.",
      }),
    };
  }
  return {
    article: parsed.value,
    price: price && "value" in price ? price.value : null,
  };
}
