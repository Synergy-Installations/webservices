import { NextRequest } from "next/server";
import {
  changeRow,
  previewRun,
} from "@com.synergy/frontend-backend-dashboard/dataImport/importRuns";
import {
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { badRequest, readJsonBody } from "../../../_submitWrite";
import { atImport, type ImportParams } from "../../_imports";

export const maxDuration = 60;

/** What becomes of each row: `?table=&state=&page=`. Stores nothing. */
const handleGet = (req: NextRequest, { params }: ImportParams) =>
  atImport(req, params.importId, async (run) => {
    const query = req.nextUrl.searchParams;
    return json({
      success: true,
      data: await previewRun(run, {
        table: query.get("table") ?? undefined,
        state: query.get("state") ?? undefined,
        page: Number(query.get("page") ?? 0),
      }),
    });
  });

/** `{ table, row, cells: { "<column>": text }, choice }`: one row by hand. */
const handlePatch = (req: NextRequest, { params }: ImportParams) =>
  atImport(req, params.importId, async (run) => {
    const body = await readJsonBody(req);
    if (!isObject(body)) return badRequest();
    await changeRow(run, readText(body.table), Number(body.row), body);
    return json({ success: true });
  });

export const GET = companyRoute(handleGet, { costs: "search" });
export const PATCH = companyRoute(handlePatch);
