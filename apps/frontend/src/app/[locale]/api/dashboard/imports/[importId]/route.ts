import { NextRequest } from "next/server";
import {
  applyRun,
  askForReading,
  discardRun,
  filesArrived,
  resumeRun,
} from "@com.synergy/frontend-backend-dashboard/dataImport/importRuns";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { badRequest, readJsonBody } from "../../_submitWrite";
import {
  answerWith,
  atImport,
  type ImportParams,
  startImportTask,
} from "../_imports";

const handleGet = (req: NextRequest, { params }: ImportParams) =>
  atImport(req, params.importId, () => answerWith(params.importId));

/**
 * `{ do }`, and everything after it goes on in the background:
 *
 * arrived  all files are in the storage
 * read     `readings`: what Claude looks for in which file
 * apply    „Übernehmen“
 * resume   „Weitermachen“, after it stopped
 */
const handlePost = (req: NextRequest, { params }: ImportParams) =>
  atImport(req, params.importId, async (run) => {
    const body = await readJsonBody(req);
    switch (isObject(body) ? body.do : null) {
      case "arrived":
        await filesArrived(params.importId);
        break;
      case "read":
        await askForReading(run, body);
        break;
      case "apply":
        await applyRun(run);
        break;
      case "resume":
        await resumeRun(run);
        break;
      default:
        return badRequest();
    }
    await startImportTask();
    return answerWith(params.importId);
  });

/** „Verwerfen“, as long as nothing was taken over. */
const handleDelete = (req: NextRequest, { params }: ImportParams) =>
  atImport(req, params.importId, async (run) => {
    await discardRun(run);
    return json({ success: true });
  });

export const maxDuration = 60;
export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost, { costs: "import" });
export const DELETE = companyRoute(handleDelete);
