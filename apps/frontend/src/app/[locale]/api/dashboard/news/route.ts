import { NextRequest } from "next/server";
import { publishedNews } from "@com.synergy/frontend-backend-dashboard/companies/newsStore";
import { json, requireUser } from "../_auth";
import { companyRoute } from "../_company";
import { requireFeature } from "../_features";
import { failed, notFound } from "../_submitWrite";

/** „Was ist neu“, for everybody who works with the dashboard. */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("news");
  if (off) return off;
  if (gate.ctx.role === "customer") return notFound();
  try {
    return json({ success: true, data: await publishedNews() });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
