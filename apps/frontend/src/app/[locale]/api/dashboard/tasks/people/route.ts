import { NextRequest } from "next/server";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { failed, notFound } from "../../_submitWrite";
import { openTasks, peopleForTask, readableProject } from "../_tasks";

/** Who can be responsible, for a task in ?submitId or without a project. */
async function handleGet(req: NextRequest) {
  const viewer = await openTasks(req);
  if ("error" in viewer) return viewer.error;
  const submitId = new URL(req.url).searchParams.get("submitId");
  if (submitId && !isDocumentId(submitId)) return notFound();
  try {
    const project = submitId ? await readableProject(viewer, submitId) : null;
    if (submitId && !project) return notFound();
    return json({
      success: true,
      data: { people: await peopleForTask(viewer, project) },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
