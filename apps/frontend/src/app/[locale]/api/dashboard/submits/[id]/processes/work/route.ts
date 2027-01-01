import { NextRequest } from "next/server";
import ProcessRun from "@com.synergy/frontend-backend-dashboard/db/models/processRun";
import { workOn } from "@com.synergy/frontend-backend-dashboard/processes/hourly";
import { json } from "../../../../_auth";
import { projectRoute } from "../../../../_company";
import { openProcessesToManage, processFailed } from "../../../../_processes";

export const maxDuration = 60;

/**
 * Does what takes its time (the assistant, other programs) while the page is
 * open. Only needed where there is no background task; the hourly run would
 * do the same later. Whoever calls it decides nothing: it is the run that
 * knows what comes next.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openProcessesToManage(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    const run = await ProcessRun.findOne(
      { submitId: gate.submitId, state: "waiting", "wait.for": "work" },
      "_id"
    )
      .sort({ dueAt: 1 })
      .lean<{ _id: unknown }>();
    if (run) await workOn(String(run._id), { until: Date.now() + 40_000 });
    return json({ success: true, data: { didWork: !!run } });
  } catch (error) {
    return processFailed(error);
  }
}

export const POST = projectRoute(handlePost, { costs: "ai" });
