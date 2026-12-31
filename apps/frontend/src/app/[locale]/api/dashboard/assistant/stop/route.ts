import type { NextRequest } from "next/server";
import { stopChat } from "@com.synergy/frontend-backend-dashboard/assistant/chatStore";
import { json } from "../../_auth";
import { failed } from "../../_submitWrite";
import { identify } from "../_open";

/** „Anhalten“, also when the assistant was switched off meanwhile. */
export async function POST(req: NextRequest) {
  const gate = await identify(req);
  if ("error" in gate) return gate.error;
  try {
    await stopChat(gate.place);
    return json({ success: true, data: null });
  } catch (error) {
    return failed(error);
  }
}
