import { NextRequest } from "next/server";
import { parseLegalText } from "@com.synergy/frontend-backend-dashboard/companies/legal";
import {
  legalOverview,
  publishText,
  tellCompanies,
  versionName,
} from "@com.synergy/frontend-backend-dashboard/companies/legalStore";
import { recordChanges } from "../../_audit";
import { json, requireUser } from "../../_auth";
import { operatorRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed, readJsonBody } from "../../_submitWrite";
import { refuse } from "../../settings/_settings";

export const maxDuration = 60;

/** Every version, and which company said yes to it. */
async function handleGet() {
  const off = await requireFeature("legalDocuments");
  if (off) return off;
  try {
    return json({ success: true, data: await legalOverview() });
  } catch (error) {
    return failed(error);
  }
}

/** Publishes a version, see `parseLegalText`; it counts for all from then on. */
async function handlePost(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("legalDocuments");
  if (off) return off;
  const parsed = parseLegalText(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const text = await publishText(parsed.value, gate.ctx.dbUserId);
    await recordChanges(
      gate.ctx,
      { entityType: "legalText", entityId: text.id },
      "create",
      "release",
      [{ key: "Veröffentlicht", before: null, after: versionName(text) }],
      versionName(text)
    );
    await tellCompanies();
    return json({ success: true, data: await legalOverview() }, 201);
  } catch (error) {
    return failed(error);
  }
}

export const GET = operatorRoute(handleGet);
export const POST = operatorRoute(handlePost);
