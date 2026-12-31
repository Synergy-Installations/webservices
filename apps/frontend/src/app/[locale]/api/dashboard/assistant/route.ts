import type { NextRequest } from "next/server";
import {
  readChat,
  resetChat,
} from "@com.synergy/frontend-backend-dashboard/assistant/chatStore";
import { runChat } from "@com.synergy/frontend-backend-dashboard/assistant/chatRun";
import {
  placeOf,
  situationOf,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/page";
import { eventStream } from "@com.synergy/frontend-backend-dashboard/assistant/stream";
import {
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../_auth";
import { badRequest, failed, readJsonBody } from "../_submitWrite";
import { assistantFor } from "./_assistant";
import type { ToolContext } from "./_context";
import { identify, namesFor, openAssistant } from "./_open";

export const maxDuration = 60;

/** The conversation as it is stored. */
export async function GET(req: NextRequest) {
  const gate = await openAssistant(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await readChat(gate.place) });
  } catch (error) {
    return failed(error);
  }
}

/** „Neues Gespräch“ */
export async function DELETE(req: NextRequest) {
  const gate = await identify(req);
  if ("error" in gate) return gate.error;
  try {
    await resetChat(gate.place);
    return json({ success: true, data: null });
  } catch (error) {
    return failed(error);
  }
}

/** A question, or null to go on with the last one. Answers with events. */
export async function POST(
  req: NextRequest,
  { params }: { params: { locale: string } }
) {
  const gate = await openAssistant(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  if (!isObject(body) || !("question" in body)) return badRequest();
  const { question } = body;
  if (question !== null && !(isObject(question) && readText(question.text))) {
    return badRequest();
  }

  const asked = question as Record<string, unknown> | null;
  const text = readText(asked?.text);
  const { submitId } = gate.place;
  const context: ToolContext = {
    req,
    locale: params.locale,
    ctx: gate.ctx,
    role: gate.role,
    submitId,
    question: text,
    seen: new Map(),
  };
  return eventStream(async (emit) =>
    runChat({
      place: gate.place,
      question: asked && {
        text,
        // The address may only say which page of this Anfrage it is.
        situation: situationOf({ ...placeOf(asked.page), submitId }),
        material: await namesFor(gate),
      },
      assistant: assistantFor(gate.role),
      context,
      emit,
    })
  );
}
