import type { NextRequest } from "next/server";
import {
  readChat,
  type StoredConversation,
} from "@com.synergy/frontend-backend-dashboard/assistant/chatStore";
import { KEPT_SENTENCES } from "@com.synergy/frontend-backend-dashboard/assistant/keeping";
import { ruleFor } from "@com.synergy/frontend-backend-dashboard/assistant/keepingStore";
import { officeMayRead } from "@com.synergy/frontend-backend-dashboard/assistant/officeReads";
import { json } from "../_auth";
import { failed } from "../_submitWrite";
import { openAssistant } from "./_open";

/**
 * The conversation as it is stored. Not in route.ts: the tools of the
 * assistant read it, too, and route.ts loads all tools.
 */
export async function currentConversation(req: NextRequest) {
  const gate = await openAssistant(req);
  if ("error" in gate) return gate.error;
  const { submitId } = gate.place;
  try {
    const [chat, rule, officeReads] = await Promise.all([
      readChat(gate.place),
      ruleFor(submitId),
      officeMayRead(submitId),
    ]);
    const data: StoredConversation = {
      ...chat,
      kept: KEPT_SENTENCES[rule],
      officeReads,
    };
    return json({ success: true, data });
  } catch (error) {
    return failed(error);
  }
}
