import { NextRequest } from "next/server";
import { parseNews } from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import {
  allNews,
  changeNews,
  removeNews,
} from "@com.synergy/frontend-backend-dashboard/companies/newsStore";
import { json, requireUser } from "../../../_auth";
import { operatorRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { failed, notFound, readJsonBody } from "../../../_submitWrite";
import { refuse } from "../../../settings/_settings";
import { recordNews } from "../_news";

type Params = { params: { newsId: string } };

async function handlePut(req: NextRequest, { params }: Params) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("news");
  if (off) return off;
  const parsed = parseNews(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const before = await changeNews(params.newsId, parsed.value);
    if (!before) return notFound();
    await recordNews(gate.ctx, before, { ...parsed.value, id: before.id });
    return json({ success: true, data: await allNews() });
  } catch (error) {
    return failed(error);
  }
}

async function handleDelete(req: NextRequest, { params }: Params) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("news");
  if (off) return off;
  try {
    const removed = await removeNews(params.newsId);
    if (!removed) return notFound();
    await recordNews(gate.ctx, removed, null);
    return json({ success: true, data: await allNews() });
  } catch (error) {
    return failed(error);
  }
}

export const PUT = operatorRoute(handlePut);
export const DELETE = operatorRoute(handleDelete);
