import { NextRequest } from "next/server";
import { tasks } from "@trigger.dev/sdk/v3";
import {
  askForExport,
  exportPage,
} from "@com.synergy/frontend-backend-dashboard/companies/dataExportStore";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { recordChanges } from "../../_audit";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { failed } from "../../_submitWrite";
import { requireOwnAdmin } from "./_data";

/** „Daten mitnehmen“: the packages there are. */
async function handleGet(req: NextRequest) {
  const gate = await requireOwnAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await exportPage() });
  } catch (error) {
    return failed(error);
  }
}

/** Asks for all the data of the company. Packed in the background. */
async function handlePost(req: NextRequest) {
  const gate = await requireOwnAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    const asked = await askForExport(gate.ctx.dbUserId);
    if ("problem" in asked) {
      return json({ success: false, error: asked.problem }, 409);
    }
    await recordChanges(
      gate.ctx,
      { entityType: "dataExport", entityId: asked.id },
      "create",
      "value",
      [{ key: "Alle Daten der Firma", before: null, after: "Angefordert" }],
      "Daten mitnehmen"
    );
    await startTask();
    return json({ success: true, data: await exportPage() }, 201);
  } catch (error) {
    return failed(error);
  }
}

/** trigger/dataExport.ts; without it the open page and the daily run work. */
async function startTask(): Promise<void> {
  if (!process.env.TRIGGER_SECRET_KEY) return;
  try {
    await tasks.trigger("data-export", {
      companyId: currentCompanyId(),
    });
  } catch (error) {
    console.error("DATA_EXPORT_TASK_NOT_STARTED", error);
  }
}

export const GET = companyRoute(handleGet, { inClosed: true });
// Also after the end: whoever leaves takes their data along.
export const POST = companyRoute(handlePost, {
  inReadOnly: true,
  inClosed: true,
  ownOnly: true,
});
