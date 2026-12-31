import { NextRequest } from "next/server";
import Equipment from "@com.synergy/frontend-backend-dashboard/models/equipment";
import {
  EquipmentInput,
  parseEquipment,
} from "@com.synergy/frontend-backend-dashboard/calendar/equipmentList";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { recordChanges } from "../../../_audit";
import { requireFeature } from "../../../_features";
import {
  badRequest,
  failed,
  notFound,
  readJsonBody,
} from "../../../_submitWrite";
import { json, requireMontageAdmin } from "../../_auth";
import { companyRoute } from "../../../_company";

/** { name, color, active }: what was sent changes. */
async function handlePatch(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await requireMontageAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("equipment");
  if (off) return off;
  if (!isDocumentId(params.id)) return notFound();
  const parsed = parseEquipment(await readJsonBody(req), { isNew: false });
  if ("error" in parsed) return badRequest(parsed.error);
  const { value } = parsed;
  try {
    const before = await Equipment.findByIdAndUpdate(
      params.id,
      { $set: value },
      { new: false, runValidators: true }
    ).lean<EquipmentInput>();
    if (!before) return notFound();
    const names = { name: "Name", color: "Farbe", active: "Aktiv" };
    await recordChanges(
      gate.ctx,
      { entityType: "equipment", entityId: params.id },
      "update",
      "value",
      (Object.keys(value) as (keyof EquipmentInput)[]).map((key) => ({
        key: names[key],
        before: before[key],
        after: value[key],
      })),
      value.name ?? before.name
    );
    return json({ success: true });
  } catch (error) {
    return failed(error);
  }
}

export const PATCH = companyRoute(handlePatch);
