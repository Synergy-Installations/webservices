import { NextRequest } from "next/server";
import {
  acceptTexts,
  coversAll,
  legalPage,
  versionName,
} from "@com.synergy/frontend-backend-dashboard/companies/legalStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { recordChanges } from "../../_audit";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed, readJsonBody } from "../../_submitWrite";

/** Admins of a company that is not the operator, who wrote the texts. */
async function open(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("legalDocuments");
  if (off) return { error: off };
  return gate.ctx.isOperator
    ? { error: json({ success: false, error: "Not found" }, 404) }
    : gate;
}

/** The texts that count now, and what the company said yes to. */
async function handleGet(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await legalPage(req.nextUrl.origin) });
  } catch (error) {
    return failed(error);
  }
}

/** Says yes: `{ textIds }`, everything there is to accept right now. */
async function handlePost(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const ids = isObject(body) ? body.textIds : null;
  try {
    if (!Array.isArray(ids) || !(await coversAll(ids))) {
      return json(
        {
          success: false,
          error:
            "Inzwischen gibt es eine neuere Fassung. Bitte die Seite neu laden und noch einmal lesen.",
        },
        409
      );
    }
    for (const text of await acceptTexts(ids, gate.ctx.dbUserId)) {
      await recordChanges(
        gate.ctx,
        { entityType: "legalText", entityId: text.id },
        "update",
        "release",
        [{ key: "Zugestimmt", before: null, after: versionName(text) }],
        versionName(text)
      );
    }
    return json({ success: true, data: await legalPage(req.nextUrl.origin) });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
// Also in a company that can only read: it has to agree before it orders.
export const POST = companyRoute(handlePost, {
  inReadOnly: true,
  ownOnly: true,
});
