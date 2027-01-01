import type { NextRequest } from "next/server";
import {
  discardUpload,
  finishUpload,
  MAX_WAITING,
  startUpload,
  type UploadPlace,
  type WaitingFiles,
  waitingFiles,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/uploads";
import {
  isDocumentId,
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../_auth";
import {
  badRequest,
  failed,
  forbidden,
  notFound,
  readJsonBody,
} from "../../_submitWrite";
import { POST as uploadTokenRoute } from "../../submits/[id]/upload-token/route";
import { callRoute } from "../_context";
import { openAssistant, openProject, type ProjectGate } from "../_open";
import { placesFor, uploadBodyFor } from "../_places";
import { assistantRoute } from "../../_company";

/**
 * Files for the assistant, before they lie anywhere (`?submitId=`):
 *
 * GET     what this person has not sorted yet, and whether they may add files
 * POST    { filename, contentType, size }: like the upload of the Anfrage,
 *         whose route checks the rights and gives the token; answers with it
 *         and the `id` of the file
 * PATCH   { id }: the file has arrived
 * DELETE  { id }: „Verwerfen“
 */

type Params = { params: { locale: string } };

/** The assistant is on, and the Anfrage may be read. */
async function open(
  req: NextRequest
): Promise<{ project: ProjectGate; place: UploadPlace } | { error: Response }> {
  const gate = await openAssistant(req);
  if ("error" in gate) return gate;
  const { submitId, ownerId } = gate.place;
  if (!submitId) return { error: badRequest() };
  const project = await openProject(req, submitId);
  return "error" in project
    ? project
    : { project, place: { submitId, ownerId } };
}

async function handleGet(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  try {
    const [files, places] = await Promise.all([
      waitingFiles(gate.place),
      placesFor(gate.project),
    ]);
    const data: WaitingFiles = {
      files: files.map(({ id, name, size, sortBefore }) => ({
        id,
        name,
        size,
        goesAt: sortBefore ? new Date(sortBefore).toISOString() : null,
      })),
      mayUpload: places.length > 0,
    };
    return json({ success: true, data });
  } catch (error) {
    return failed(error);
  }
}

async function handlePost(req: NextRequest, { params }: Params) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  const { project, place } = gate;
  try {
    const body = await readJsonBody(req);
    if (!isObject(body)) return badRequest();
    const name = readText(body.filename).slice(0, 300);
    if ((await waitingFiles(place)).length >= MAX_WAITING) {
      return badRequest("Bitte zuerst die Dateien einsortieren, die warten.");
    }
    const [target] = await placesFor(project);
    if (!target) return forbidden();
    const answer = await callRoute(
      { req, locale: params.locale },
      uploadTokenRoute,
      {
        path: `submits/${place.submitId}/upload-token`,
        params: { id: place.submitId },
        body: {
          filename: name,
          contentType: body.contentType,
          size: body.size,
          ...uploadBodyFor(target),
        },
      }
    );
    if (!answer.ok) return answer;
    const grant = (await answer.json()) as {
      path: string;
      contentType: string;
    };
    const id = await startUpload(place, {
      name,
      filePath: `/${grant.path}`,
      size: Number(body.size),
      type: grant.contentType,
    });
    return json({ ...grant, id });
  } catch (error) {
    return failed(error);
  }
}

async function readId(req: NextRequest): Promise<string | null> {
  const body = await readJsonBody(req);
  return isObject(body) && isDocumentId(body.id) ? String(body.id) : null;
}

async function handlePatch(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  try {
    const id = await readId(req);
    if (!id) return badRequest();
    return (await finishUpload(gate.place, id))
      ? json({ success: true, data: null })
      : notFound();
  } catch (error) {
    return failed(error);
  }
}

async function handleDelete(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  try {
    const id = await readId(req);
    if (!id) return badRequest();
    await discardUpload(gate.place, id);
    return json({ success: true, data: null });
  } catch (error) {
    return failed(error);
  }
}

export const GET = assistantRoute(handleGet);
export const POST = assistantRoute(handlePost);
export const PATCH = assistantRoute(handlePatch);
export const DELETE = assistantRoute(handleDelete);
