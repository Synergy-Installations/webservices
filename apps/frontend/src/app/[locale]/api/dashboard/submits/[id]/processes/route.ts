import { NextRequest } from "next/server";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  startable,
  startByHand,
} from "@com.synergy/frontend-backend-dashboard/processes/control";
import { runsOfProject } from "@com.synergy/frontend-backend-dashboard/processes/runView";
import { findRun } from "@com.synergy/frontend-backend-dashboard/processes/runStore";
import { processSettings } from "@com.synergy/frontend-backend-dashboard/processes/settings";
import { hasBackground } from "@com.synergy/frontend-backend-dashboard/processes/work";
import { json } from "../../../_auth";
import { projectRoute } from "../../../_company";
import {
  goOnAndShow,
  noteRunChange,
  openProcesses,
  openProcessesToManage,
  processFailed,
} from "../../../_processes";
import { badRequest, notFound, readJsonBody } from "../../../_submitWrite";

type Params = { params: { id: string } };

/** What is going on in this project, and what can be started. */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openProcesses(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    const [{ isPaused }, runs, processes] = await Promise.all([
      processSettings(),
      runsOfProject(gate.submitId),
      gate.mayManage ? startable(gate.submitId) : [],
    ]);
    return json({
      success: true,
      data: {
        isPaused,
        mayManage: gate.mayManage,
        runs,
        startable: processes.map(({ id, name, note }) => ({ id, name, note })),
        // Without a background task the open page does it (work/route.ts).
        needsWork:
          !isPaused &&
          gate.mayManage &&
          !hasBackground() &&
          runs.some(
            ({ state, current }) =>
              state === "waiting" && current?.waitsFor === "work"
          ),
      },
    });
  } catch (error) {
    return processFailed(error);
  }
}

/** { processId }: starts it by hand. */
async function handlePost(req: NextRequest, { params }: Params) {
  const gate = await openProcessesToManage(req, params.id);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const processId = isObject(body) ? body.processId : null;
  if (typeof processId !== "string") return badRequest();
  try {
    const runId = await startByHand(
      processId,
      gate.submitId,
      gate.ctx.dbUserId,
      new Date()
    );
    const run = await findRun(runId);
    if (!run) return notFound();
    await noteRunChange(gate.ctx, run, "Von Hand gestartet");
    return await goOnAndShow(run);
  } catch (error) {
    return processFailed(error);
  }
}

export const GET = projectRoute(handleGet);
export const POST = projectRoute(handlePost);
