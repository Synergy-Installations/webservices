import { NextRequest } from "next/server";
import Article, {
  ArticleInterface,
} from "@com.synergy/frontend-backend-dashboard/models/article";
import { withPrice } from "@com.synergy/frontend-backend-dashboard/material/article";
import {
  isDuplicate,
  toStoredArticle,
} from "@com.synergy/frontend-backend-dashboard/material/articleStore";
import { articleChanges } from "@com.synergy/frontend-backend-dashboard/material/changes";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { TENANT_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { recordChanges } from "../../_audit";
import { json } from "../../_auth";
import { failed, notFound, readJsonBody } from "../../_submitWrite";
import { openPrices, refuse } from "../../partners/_prices";
import { DUPLICATE_NUMBER, readArticleBody } from "../_articles";

/** A new price keeps the one it replaces (`withPrice`). */
export async function PUT(
  req: NextRequest,
  { params }: { params: { articleId: string } }
) {
  const gate = await openPrices(req, "write", ["dealers"]);
  if ("error" in gate) return gate.error;
  if (!isDocumentId(params.articleId)) return notFound();
  try {
    const input = await readArticleBody(await readJsonBody(req));
    if ("error" in input) return input.error;
    const filter = { _id: params.articleId, tenantId: TENANT_ID };
    const doc = await Article.findOne(filter).lean<ArticleInterface>();
    if (!doc) return notFound();
    const before = toStoredArticle(doc);
    const prices = input.price && withPrice(before, input.price);
    const saved = await Article.findOneAndUpdate(
      // An import at the same moment must not lose its price.
      { ...filter, updatedAt: doc.updatedAt },
      { $set: { ...input.article, ...(prices ?? {}) } },
      { new: true, runValidators: true }
    ).lean<ArticleInterface>();
    if (!saved) {
      return json(
        {
          success: false,
          error:
            "Den Artikel hat gerade jemand anderer geändert. Bitte die Seite neu laden und noch einmal versuchen.",
        },
        409
      );
    }
    const after = toStoredArticle(saved);
    await recordChanges(
      gate.ctx,
      { entityType: "article", entityId: params.articleId },
      "update",
      "value",
      articleChanges(before, after),
      after.name
    );
    return json({ success: true, data: after });
  } catch (error) {
    return isDuplicate(error) ? refuse(DUPLICATE_NUMBER) : failed(error);
  }
}
