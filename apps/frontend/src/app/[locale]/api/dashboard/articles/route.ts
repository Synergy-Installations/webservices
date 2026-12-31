import { NextRequest } from "next/server";
import Article from "@com.synergy/frontend-backend-dashboard/models/article";
import {
  isDuplicate,
  listArticles,
  toStoredArticle,
} from "@com.synergy/frontend-backend-dashboard/material/articleStore";
import { articleChanges } from "@com.synergy/frontend-backend-dashboard/material/changes";
import { recordChanges } from "../_audit";
import { json } from "../_auth";
import { failed, readJsonBody } from "../_submitWrite";
import { openPrices, refuse } from "../partners/_prices";
import { DUPLICATE_NUMBER, readArticleBody } from "./_articles";
import { companyRoute } from "../_company";

/** All articles with their prices, also earlier ones. Office only. */
async function handleGet(req: NextRequest) {
  const gate = await openPrices(req, "read", ["dealers", "offers"]);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await listArticles() });
  } catch (error) {
    return failed(error);
  }
}

async function handlePost(req: NextRequest) {
  const gate = await openPrices(req, "write", ["dealers"]);
  if ("error" in gate) return gate.error;
  try {
    const input = await readArticleBody(await readJsonBody(req));
    if ("error" in input) return input.error;
    const { article, price } = input;
    const created = await Article.create({
      ...article,
      price,
      earlierPrices: [],
    });
    await recordChanges(
      gate.ctx,
      { entityType: "article", entityId: String(created._id) },
      "create",
      "value",
      articleChanges(null, { ...article, price }),
      article.name
    );
    return json({ success: true, data: toStoredArticle(created) }, 201);
  } catch (error) {
    return isDuplicate(error) ? refuse(DUPLICATE_NUMBER) : failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
