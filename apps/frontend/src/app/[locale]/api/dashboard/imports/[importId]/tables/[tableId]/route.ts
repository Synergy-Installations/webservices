import { NextRequest } from "next/server";
import { changeTable } from "@com.synergy/frontend-backend-dashboard/dataImport/importRuns";
import { companyRoute } from "../../../../_company";
import { readJsonBody } from "../../../../_submitWrite";
import { answerWith, atImport } from "../../../_imports";

type Context = { params: { importId: string; tableId: string } };

/**
 * One list of an import: `{ isOn, targets, mapping, options, words }`, only
 * what changes. `targets` without `mapping` looks at the columns again.
 */
const handlePatch = (req: NextRequest, { params }: Context) =>
  atImport(req, params.importId, async (run) => {
    await changeTable(run, params.tableId, await readJsonBody(req));
    return answerWith(params.importId);
  });

export const PATCH = companyRoute(handlePatch);
