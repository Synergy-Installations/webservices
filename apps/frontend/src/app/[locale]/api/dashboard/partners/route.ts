import { NextRequest } from "next/server";
import Partner, {
  PartnerInterface,
} from "@com.synergy/frontend-backend-dashboard/models/partner";
import { partnerChanges } from "@com.synergy/frontend-backend-dashboard/material/changes";
import { parsePartner } from "@com.synergy/frontend-backend-dashboard/material/partner";
import { TENANT_ID } from "@com.synergy/frontend-backend-dashboard/platform/tenant";
import { recordChanges } from "../_audit";
import { json } from "../_auth";
import { failed, readJsonBody } from "../_submitWrite";
import { openPrices, refuse } from "./_prices";

/** Dealers, Subfirmen and others, with note and reliability: office only. */
export async function GET(req: NextRequest) {
  const gate = await openPrices(req, "read", ["dealers"]);
  if ("error" in gate) return gate.error;
  try {
    const partners = await Partner.find({ tenantId: TENANT_ID })
      .sort({ name: 1 })
      .lean<PartnerInterface[]>();
    return json({ success: true, data: partners });
  } catch (error) {
    return failed(error);
  }
}

export async function POST(req: NextRequest) {
  const gate = await openPrices(req, "write", ["dealers"]);
  if ("error" in gate) return gate.error;
  const parsed = parsePartner(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const partner = await Partner.create(parsed.value);
    await recordChanges(
      gate.ctx,
      { entityType: "partner", entityId: String(partner._id) },
      "create",
      "value",
      partnerChanges(null, parsed.value),
      parsed.value.name
    );
    return json({ success: true, data: partner }, 201);
  } catch (error) {
    return failed(error);
  }
}
