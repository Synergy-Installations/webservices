import { NextRequest } from "next/server";
import { problemsFile } from "@com.synergy/frontend-backend-dashboard/dataImport/importRuns";
import { contentDisposition } from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import { companyRoute } from "../../../_company";
import { atImport, type ImportParams } from "../../_imports";

export const maxDuration = 60;

/** The rows with a mistake and why, to put right in Excel. */
const handleGet = (req: NextRequest, { params }: ImportParams) =>
  atImport(
    req,
    params.importId,
    async (run) =>
      new Response(await problemsFile(run), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": contentDisposition(
            "Zeilen mit Fehlern.csv",
            "attachment"
          ),
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      })
  );

export const GET = companyRoute(handleGet, { costs: "export" });
