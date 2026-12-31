import { NextRequest } from "next/server";
import Equipment from "@com.synergy/frontend-backend-dashboard/models/equipment";
import { listEquipment } from "@com.synergy/frontend-backend-dashboard/calendar/equipment";
import { parseEquipment } from "@com.synergy/frontend-backend-dashboard/calendar/equipmentList";
import {
  isDayKey,
  isDocumentId,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { recordChanges } from "../../_audit";
import { requireFeature } from "../../_features";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { json, requireMontageAdmin } from "../_auth";
import { companyRoute } from "../../_company";

/** Enough for the longest job. */
const MAX_DAYS = 200;

/**
 * All equipment. `?days=2027-01-12,…&submitId=…` adds on which of these days
 * each is taken by another Anfrage.
 */
async function handleGet(req: NextRequest) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("equipment");
  if (off) return off;
  const { searchParams } = new URL(req.url);
  const submitId = searchParams.get("submitId");
  const days = (searchParams.get("days") ?? "").split(",").filter(isDayKey);
  try {
    return json({
      success: true,
      data: await listEquipment({
        days: days.slice(0, MAX_DAYS),
        submitId: isDocumentId(submitId) ? submitId : null,
      }),
    });
  } catch (error) {
    return failed(error);
  }
}

/** { name, color } */
async function handlePost(req: NextRequest) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("equipment");
  if (off) return off;
  const parsed = parseEquipment(await readJsonBody(req), { isNew: true });
  if ("error" in parsed) return badRequest(parsed.error);
  try {
    const { _id, name } = await Equipment.create(parsed.value);
    await recordChanges(
      gate.ctx,
      { entityType: "equipment", entityId: String(_id) },
      "create",
      "value",
      [{ key: "Name", before: null, after: name }],
      name
    );
    return json({ success: true, data: { _id: String(_id) } }, 201);
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
