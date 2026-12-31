import { NextRequest } from "next/server";
import {
  parseTask,
  readTaskFilters,
} from "@com.synergy/frontend-backend-dashboard/daily/tasks";
import {
  createTask,
  listTasks,
} from "@com.synergy/frontend-backend-dashboard/daily/taskStore";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../_auth";
import { companyRoute } from "../_company";
import { badRequest, failed, notFound, readJsonBody } from "../_submitWrite";
import { refuse } from "../partners/_prices";
import {
  openTasks,
  readableProject,
  refuseTask,
  tellAssignee,
} from "./_tasks";

/** ?who&due&project&done, and ?submitId for those of one Anfrage. */
async function handleGet(req: NextRequest) {
  const viewer = await openTasks(req);
  if ("error" in viewer) return viewer.error;
  const params = Object.fromEntries(new URL(req.url).searchParams);
  const submitId = params.submitId ?? null;
  if (submitId !== null && !isDocumentId(submitId)) return notFound();
  try {
    if (submitId && !(await readableProject(viewer, submitId))) {
      return notFound();
    }
    return json({
      success: true,
      data: await listTasks(viewer, readTaskFilters(params), submitId),
    });
  } catch (error) {
    return failed(error);
  }
}

async function handlePost(req: NextRequest) {
  const viewer = await openTasks(req);
  if ("error" in viewer) return viewer.error;
  const body = await readJsonBody(req);
  if (body === null) return badRequest("Bitte noch einmal versuchen.");
  const parsed = parseTask(body);
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const refused = await refuseTask(viewer, parsed.value);
    if (refused) return refuse(refused);
    const id = await createTask(parsed.value, viewer.ctx.dbUserId);
    await tellAssignee(viewer, id, parsed.value);
    return json({ success: true, data: { _id: id } }, 201);
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
