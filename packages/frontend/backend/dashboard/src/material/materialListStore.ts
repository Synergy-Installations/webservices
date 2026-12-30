/** Reads and changes the material list of an Anfrage. Server only. */
import BillOfMaterials, {
  BillOfMaterialsInterface,
} from "../db/models/billOfMaterials";
import Partner from "../db/models/partner";
import { TENANT_ID } from "../platform/tenant";
import { MATERIAL_LIMITS, MaterialLine } from "./billOfMaterials";
import type { MaterialStatus } from "./materialStatus";

export type ListedMaterial = MaterialLine & MaterialStatus & { _id: string };

/** The list, in the order the lines were added. */
export async function readMaterialList(
  submitId: string
): Promise<ListedMaterial[]> {
  const list = await BillOfMaterials.findOne({
    submitId,
  }).lean<BillOfMaterialsInterface>();
  return (list?.lines ?? []).map((line) => ({
    _id: String(line._id),
    articleId: line.articleId ? String(line.articleId) : null,
    name: line.name,
    quantity: line.quantity,
    unit: line.unit,
    source: line.source,
    assumed: line.assumed,
    asOf: line.asOf,
    // Lines from before the list had a state.
    state: line.state ?? "open",
    installed: line.installed ?? null,
    dealer: line.dealer ?? "",
    note: line.note ?? "",
  }));
}

/** False if the list would get too long. */
export async function addMaterialLines(
  submitId: string,
  lines: readonly (MaterialLine & Partial<MaterialStatus>)[]
): Promise<boolean> {
  if (!lines.length) return true;
  const existing = await readMaterialList(submitId);
  if (existing.length + lines.length > MATERIAL_LIMITS.lines) return false;
  const push = () =>
    BillOfMaterials.updateOne(
      { submitId },
      { $push: { lines: { $each: lines } } },
      { upsert: true, runValidators: true }
    );
  try {
    await push();
  } catch (error) {
    // Two people wrote the first line at the same moment: now it is there.
    if ((error as { code?: unknown } | null)?.code !== 11000) throw error;
    await push();
  }
  return true;
}

/** Changes these fields of one line; false if it is gone. */
export async function changeMaterialLine(
  submitId: string,
  lineId: string,
  change: Partial<MaterialLine & MaterialStatus>
): Promise<boolean> {
  const $set = Object.fromEntries(
    Object.entries(change).map(([key, value]) => [`lines.$.${key}`, value])
  );
  const { matchedCount } = await BillOfMaterials.updateOne(
    { submitId, "lines._id": lineId },
    { $set },
    { runValidators: true }
  );
  return matchedCount > 0;
}

export async function removeMaterialLine(
  submitId: string,
  lineId: string
): Promise<void> {
  await BillOfMaterials.updateOne(
    { submitId },
    { $pull: { lines: { _id: lineId } } }
  );
}

/** Dealers to choose from: the known ones and those written before. */
export async function knownDealers(): Promise<string[]> {
  const [partners, written] = await Promise.all([
    Partner.find(
      { tenantId: TENANT_ID, kind: "dealer", active: true },
      "name"
    ).lean<{ name: string }[]>(),
    BillOfMaterials.distinct("lines.dealer", { tenantId: TENANT_ID }),
  ]);
  const names = [...partners.map((partner) => partner.name), ...written];
  return Array.from(new Set(names.filter(Boolean) as string[]))
    .sort((a, b) => a.localeCompare(b, "de"))
    .slice(0, 200);
}
