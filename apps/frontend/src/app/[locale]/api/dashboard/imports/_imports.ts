import { NextRequest } from "next/server";
import { tasks } from "@trigger.dev/sdk/v3";
import {
  findRun,
  ImportError,
  viewRun,
} from "@com.synergy/frontend-backend-dashboard/dataImport/importRuns";
import type { ImportRunInterface } from "@com.synergy/frontend-backend-dashboard/models/importRun";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { json, requireAdmin } from "../_auth";
import { requireFeature } from "../_features";
import { failed } from "../_submitWrite";

/**
 * „Importieren“ is for the admins of the company itself: it makes many
 * things at once, in all areas. Somebody who was let in for help sees it,
 * but takes nothing over in the name of the company.
 */
export async function openImports(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("dataImport");
  if (off) return { error: off };
  return gate.ctx.support
    ? {
        error: json(
          {
            success: false,
            error: "Das können nur die Administratoren der Firma selbst.",
          },
          403
        ),
      }
    : gate;
}

export type ImportParams = { params: { importId: string } };

/** Runs the work for one import; what is wrong is said in the answer. */
export async function atImport(
  req: NextRequest,
  importId: string,
  work: (run: ImportRunInterface, dbUserId: string) => Promise<Response>
): Promise<Response> {
  const gate = await openImports(req);
  if ("error" in gate) return gate.error;
  return answered(async () => work(await findRun(importId), gate.ctx.dbUserId));
}

export async function answered(
  work: () => Promise<Response>
): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    return error instanceof ImportError
      ? json({ success: false, error: error.message }, error.status)
      : failed(error);
  }
}

/** The import as it is now. */
export const answerWith = async (importId: string): Promise<Response> =>
  json({ success: true, data: await viewRun(await findRun(importId)) });

/** trigger/dataImport.ts; without it the open page works. */
export async function startImportTask(): Promise<void> {
  if (!process.env.TRIGGER_SECRET_KEY) return;
  try {
    await tasks.trigger("data-import", { companyId: currentCompanyId() });
  } catch (error) {
    console.error("DATA_IMPORT_TASK_NOT_STARTED", error);
  }
}
