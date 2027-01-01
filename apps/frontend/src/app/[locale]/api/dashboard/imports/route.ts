import { NextRequest } from "next/server";
import {
  listRuns,
  startRun,
} from "@com.synergy/frontend-backend-dashboard/dataImport/importRuns";
import { allowedTargets } from "@com.synergy/frontend-backend-dashboard/dataImport/known";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { json } from "../_auth";
import { companyRoute } from "../_company";
import { readJsonBody } from "../_submitWrite";
import { answered, openImports } from "./_imports";

/** What was imported, and what can be. */
async function handleGet(req: NextRequest) {
  const gate = await openImports(req);
  if ("error" in gate) return gate.error;
  return answered(async () => {
    const [runs, targets, hasReading] = await Promise.all([
      listRuns(),
      allowedTargets(),
      isFeatureOn("dataImportReading"),
    ]);
    return json({ success: true, data: { runs, targets, hasReading } });
  });
}

/**
 * `{ files: [{ name, size, type }] }`. Answers with the id and how the
 * browser brings each file to the storage; then `{ do: "arrived" }`.
 */
async function handlePost(req: NextRequest) {
  const gate = await openImports(req);
  if ("error" in gate) return gate.error;
  return answered(async () =>
    json(
      {
        success: true,
        data: await startRun(await readJsonBody(req), gate.ctx.dbUserId),
      },
      201
    )
  );
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost, { costs: "import" });
