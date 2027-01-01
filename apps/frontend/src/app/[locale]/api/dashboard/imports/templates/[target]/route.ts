import { NextRequest } from "next/server";
import { isTarget } from "@com.synergy/frontend-backend-dashboard/dataImport/targets";
import {
  templateFile,
  templateName,
} from "@com.synergy/frontend-backend-dashboard/dataImport/templates";
import { contentDisposition } from "@com.synergy/frontend-backend-dashboard/storage/submitFiles";
import { companyRoute } from "../../../_company";
import { notFound } from "../../../_submitWrite";
import { openImports } from "../../_imports";

/** An empty table with the headings and one line as an example. */
async function handleGet(
  req: NextRequest,
  { params }: { params: { target: string } }
) {
  const gate = await openImports(req);
  if ("error" in gate) return gate.error;
  if (!isTarget(params.target)) return notFound();
  return new Response(new Uint8Array(templateFile(params.target)), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": contentDisposition(
        templateName(params.target),
        "attachment"
      ),
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const GET = companyRoute(handleGet);
