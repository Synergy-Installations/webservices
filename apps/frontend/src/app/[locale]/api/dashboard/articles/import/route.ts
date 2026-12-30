import { NextRequest } from "next/server";
import Partner from "@com.synergy/frontend-backend-dashboard/models/partner";
import {
  applyPriceImport,
  loadPriceMapping,
  previewPriceImport,
} from "@com.synergy/frontend-backend-dashboard/material/articleStore";
import { parsePriceImport } from "@com.synergy/frontend-backend-dashboard/material/priceImport";
import {
  isDocumentId,
  isObject,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { TENANT_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { recordChanges } from "../../_audit";
import { json } from "../../_auth";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { openPrices } from "../../partners/_prices";

export const maxDuration = 60;

/** The dealer the list is from: null for „ohne Händler“. */
async function readPartner(
  value: unknown
): Promise<{ partnerId: string | null; name: string } | null> {
  if (!value) return { partnerId: null, name: "ohne Händler" };
  if (!isDocumentId(value)) return null;
  const partner = await Partner.findOne(
    { _id: value, tenantId: TENANT_ID },
    "name"
  ).lean<{ name: string }>();
  return partner ? { partnerId: value, name: partner.name } : null;
}

/** ?partnerId= → how the list of this dealer was read last time, or null. */
export async function GET(req: NextRequest) {
  const gate = await openPrices(req, "write", ["dealers"]);
  if ("error" in gate) return gate.error;
  try {
    const partner = await readPartner(
      req.nextUrl.searchParams.get("partnerId")
    );
    if (!partner) return badRequest("Diesen Händler gibt es nicht.");
    return json({
      success: true,
      data: await loadPriceMapping(partner.partnerId),
    });
  } catch (error) {
    return failed(error);
  }
}

/**
 * { partnerId, kind, content, mapping, defaults, provenance, accepted,
 * apply }. Without `apply` it only answers what would change. Both read the
 * list again, so nothing is applied that was not in the list.
 */
export async function POST(req: NextRequest) {
  const gate = await openPrices(req, "write", ["dealers"]);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const parsed = parsePriceImport(body);
  if ("error" in parsed) return badRequest(parsed.error);
  const { partnerId: sent, apply } = isObject(body) ? body : {};
  try {
    const partner = await readPartner(sent);
    if (!partner) return badRequest("Diesen Händler gibt es nicht.");
    if (apply !== true) {
      const preview = await previewPriceImport(partner.partnerId, parsed.value);
      return "error" in preview
        ? badRequest(preview.error)
        : json({ success: true, data: { rows: preview.rows, applied: null } });
    }
    const result = await applyPriceImport(partner.partnerId, parsed.value);
    if ("error" in result) return badRequest(result.error);
    const { changes, ...applied } = result;
    if (partner.partnerId) {
      await recordChanges(
        gate.ctx,
        { entityType: "partner", entityId: partner.partnerId },
        "update",
        "value",
        changes,
        `Preise von ${partner.name} (${parsed.value.provenance.source})`
      );
    } else {
      await recordChanges(
        gate.ctx,
        { entityType: "article", entityId: "000000000000000000000022" },
        "update",
        "value",
        changes,
        `Preise ohne Händler (${parsed.value.provenance.source})`
      );
    }
    return json({ success: true, data: { rows: [], applied } });
  } catch (error) {
    return failed(error);
  }
}
