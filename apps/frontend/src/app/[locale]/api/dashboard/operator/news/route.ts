import { NextRequest } from "next/server";
import { parseNews } from "@com.synergy/frontend-backend-dashboard/companies/helpRules";
import {
  addNews,
  allNews,
} from "@com.synergy/frontend-backend-dashboard/companies/newsStore";
import { json, requireUser } from "../../_auth";
import { operatorRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed, readJsonBody } from "../../_submitWrite";
import { refuse } from "../../settings/_settings";
import { recordNews } from "./_news";

/** All entries of „Was ist neu“, drafts as well. */
async function handleGet() {
  const off = await requireFeature("news");
  if (off) return off;
  try {
    return json({ success: true, data: await allNews() });
  } catch (error) {
    return failed(error);
  }
}

/** A new entry: `{ title, text, day, isPublished }`. */
async function handlePost(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("news");
  if (off) return off;
  const parsed = parseNews(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const added = await addNews(parsed.value);
    await recordNews(gate.ctx, null, added);
    return json({ success: true, data: await allNews() }, 201);
  } catch (error) {
    return failed(error);
  }
}

export const GET = operatorRoute(handleGet);
export const POST = operatorRoute(handlePost);
