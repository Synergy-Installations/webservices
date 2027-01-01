import { NextRequest } from "next/server";
import {
  listProcessRuns,
  type LogFilter,
} from "@com.synergy/frontend-backend-dashboard/processes/runView";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { openProcessSettings, processFailed } from "../../../_processes";

const FILTERS: readonly LogFilter[] = ["all", "live", "stuck"];

/** „Protokoll“: ?process=<id>&filter=live&before=<start of the last one> */
async function handleGet(req: NextRequest) {
  const gate = await openProcessSettings(req);
  if ("error" in gate) return gate.error;
  const query = req.nextUrl.searchParams;
  const asked = query.get("filter") as LogFilter;
  const before = new Date(query.get("before") ?? "");
  try {
    return json({
      success: true,
      data: await listProcessRuns({
        processId: query.get("process"),
        filter: FILTERS.includes(asked) ? asked : "all",
        before: Number.isNaN(before.getTime()) ? null : before,
      }),
    });
  } catch (error) {
    return processFailed(error);
  }
}

export const GET = companyRoute(handleGet);
