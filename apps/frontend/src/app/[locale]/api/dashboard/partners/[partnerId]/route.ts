import { NextRequest } from "next/server";
import Partner, {
  PartnerInterface,
} from "@com.synergy/frontend-backend-dashboard/models/partner";
import { partnerChanges } from "@com.synergy/frontend-backend-dashboard/material/changes";
import { parsePartner } from "@com.synergy/frontend-backend-dashboard/material/partner";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { TENANT_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { recordChanges } from "../../_audit";
import { json } from "../../_auth";
import { failed, notFound, readJsonBody } from "../../_submitWrite";
import { openPrices, refuse } from "../_prices";

/** Partners are never deleted, only switched off: old offers name them. */
export async function PUT(
  req: NextRequest,
  { params }: { params: { partnerId: string } }
) {
  const gate = await openPrices(req, "write", ["dealers"]);
  if ("error" in gate) return gate.error;
  if (!isDocumentId(params.partnerId)) return notFound();
  const parsed = parsePartner(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const before = await Partner.findOneAndUpdate(
      { _id: params.partnerId, tenantId: TENANT_ID },
      { $set: parsed.value },
      { new: false, runValidators: true }
    ).lean<PartnerInterface>();
    if (!before) return notFound();
    await recordChanges(
      gate.ctx,
      { entityType: "partner", entityId: params.partnerId },
      "update",
      "value",
      partnerChanges(before, parsed.value),
      parsed.value.name
    );
    return json({
      success: true,
      data: { ...before, ...parsed.value },
    });
  } catch (error) {
    return failed(error);
  }
}
