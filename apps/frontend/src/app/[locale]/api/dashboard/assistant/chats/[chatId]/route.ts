import type { NextRequest } from "next/server";
import { KEPT_SENTENCES } from "@com.synergy/frontend-backend-dashboard/assistant/keeping";
import { ruleFor } from "@com.synergy/frontend-backend-dashboard/assistant/keepingStore";
import {
  deleteChat,
  type PastChat,
  type ReadChat,
  readOwnChat,
  renameChat,
  resumeChat,
} from "@com.synergy/frontend-backend-dashboard/assistant/pastChats";
import {
  isDocumentId,
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../../_auth";
import { assistantRoute } from "../../../_company";
import {
  badRequest,
  failed,
  notFound,
  readJsonBody,
} from "../../../_submitWrite";
import { readableNames } from "../../_chats";
import { type AssistantGate, identify, openAssistant } from "../../_open";

/**
 * One own conversation, also one that is going on elsewhere:
 *
 * GET     to read it
 * PATCH   { title }: another name
 * POST    „Weiterführen“: it is the running one again, and the one that was
 *         running lies aside. Answers with where it goes on.
 * DELETE  gone for good
 */

type Params = { params: { chatId: string } };

/** Null also if it is about an Anfrage the person may no longer read. */
async function findChat(
  gate: AssistantGate,
  chatId: string
): Promise<{ chat: PastChat; project: string | null } | null> {
  if (!isDocumentId(chatId)) return null;
  const chat = await readOwnChat(gate.place.ownerId, chatId);
  if (!chat?.submitId) return chat && { chat, project: null };
  const project = (await readableNames(gate, [chat.submitId])).get(
    chat.submitId
  );
  return project === undefined ? null : { chat, project };
}

const gone = () =>
  json(
    {
      success: false,
      error: "Dieses Gespräch gibt es nicht mehr.",
    },
    404
  );

async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openAssistant(req);
  if ("error" in gate) return gate.error;
  try {
    const found = await findChat(gate, params.chatId);
    if (!found) return gone();
    const { chat, project } = found;
    const data: ReadChat = {
      ...chat,
      project,
      kept: KEPT_SENTENCES[await ruleFor(chat.submitId)],
    };
    return json({ success: true, data });
  } catch (error) {
    return failed(error);
  }
}

async function handlePatch(req: NextRequest, { params }: Params) {
  const gate = await openAssistant(req);
  if ("error" in gate) return gate.error;
  try {
    const body = await readJsonBody(req);
    const title = isObject(body) ? readText(body.title) : "";
    if (!title) return badRequest("Bitte einen Namen eingeben.");
    if (!(await findChat(gate, params.chatId))) return gone();
    const renamed = await renameChat(gate.place.ownerId, params.chatId, title);
    return renamed ? json({ success: true, data: { title: renamed } }) : gone();
  } catch (error) {
    return failed(error);
  }
}

async function handlePost(req: NextRequest, { params }: Params) {
  const gate = await openAssistant(req);
  if ("error" in gate) return gate.error;
  try {
    if (!(await findChat(gate, params.chatId))) return gone();
    const place = await resumeChat(gate.place.ownerId, params.chatId);
    return place
      ? json({ success: true, data: { submitId: place.submitId } })
      : gone();
  } catch (error) {
    return failed(error);
  }
}

/** Also when the assistant was switched off meanwhile. */
async function handleDelete(req: NextRequest, { params }: Params) {
  const gate = await identify(req);
  if ("error" in gate) return gate.error;
  try {
    return isDocumentId(params.chatId) &&
      (await deleteChat(gate.place.ownerId, params.chatId))
      ? json({ success: true, data: null })
      : notFound();
  } catch (error) {
    return failed(error);
  }
}

export const GET = assistantRoute(handleGet);
export const PATCH = assistantRoute(handlePatch);
export const POST = assistantRoute(handlePost);
export const DELETE = assistantRoute(handleDelete);
