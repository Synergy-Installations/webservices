import { NextRequest } from "next/server";
import {
  previewUndoOf,
  undoRun,
} from "@com.synergy/frontend-backend-dashboard/dataImport/importRuns";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { readJsonBody } from "../../../_submitWrite";
import {
  answerWith,
  atImport,
  type ImportParams,
  startImportTask,
} from "../../_imports";

export const maxDuration = 60;

/** What would go, what was changed since, and what stays. */
const handleGet = (req: NextRequest, { params }: ImportParams) =>
  atImport(req, params.importId, async (run) =>
    json({ success: true, data: await previewUndoOf(run) })
  );

/** `{ withChanged }`: also what somebody changed since. */
const handlePost = (req: NextRequest, { params }: ImportParams) =>
  atImport(req, params.importId, async (run, dbUserId) => {
    const body = await readJsonBody(req);
    await undoRun(run, {
      withChanged: isObject(body) && body.withChanged === true,
      by: dbUserId,
    });
    await startImportTask();
    return answerWith(params.importId);
  });

export const GET = companyRoute(handleGet, { costs: "search" });
export const POST = companyRoute(handlePost, { costs: "import" });
