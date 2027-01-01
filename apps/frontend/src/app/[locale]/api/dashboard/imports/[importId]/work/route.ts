import { NextRequest } from "next/server";
import { workOnImports } from "@com.synergy/frontend-backend-dashboard/dataImport/importWork";
import { companyRoute } from "../../../_company";
import { answerWith, atImport, type ImportParams } from "../../_imports";

export const maxDuration = 60;

/**
 * Does the next piece. The open page calls it until the import is through;
 * if the task at Trigger.dev is at it, this only says how far it is.
 */
const handlePost = (req: NextRequest, { params }: ImportParams) =>
  atImport(req, params.importId, async () => {
    await workOnImports(20_000, params.importId);
    return answerWith(params.importId);
  });

export const POST = companyRoute(handlePost);
