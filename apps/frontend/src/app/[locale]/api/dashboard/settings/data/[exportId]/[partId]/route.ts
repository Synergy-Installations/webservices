import { NextRequest } from "next/server";
import { findPart } from "@com.synergy/frontend-backend-dashboard/companies/dataExportStore";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { recordChanges } from "../../../../_audit";
import { companyRoute } from "../../../../_company";
import { fileMessage, sendStoredFile } from "../../../../_submitFiles";
import { requireOwnAdmin } from "../../_data";

export const maxDuration = 60;

const GONE =
  "Dieses Paket gibt es nicht mehr. Unter Einstellungen → Daten können Sie Ihre Daten neu anfordern.";

/** One package, for signed-in admins of this company, as long as it is there. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { exportId: string; partId: string } }
) {
  const gate = await requireOwnAdmin(req);
  if ("error" in gate) {
    return fileMessage(
      "Dafür müssen Sie als Administrator der Firma angemeldet sein.",
      gate.error.status
    );
  }
  const part = isDocumentId(params.exportId)
    ? await findPart(params.exportId, params.partId)
    : null;
  if (!part) return fileMessage(GONE, 404);
  await recordChanges(
    gate.ctx,
    { entityType: "dataExport", entityId: params.exportId },
    "update",
    "value",
    [{ key: part.name, before: null, after: "Geholt" }],
    "Daten mitnehmen"
  );
  // Straight from the storage: a package may take longer than a request.
  return sendStoredFile(req, {
    ctx: gate.ctx,
    submitId: null,
    kind: "export",
    itemId: params.exportId,
    file: part,
  });
}

export const GET = companyRoute(handleGet, { inClosed: true });
