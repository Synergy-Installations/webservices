import type { NextRequest } from "next/server";
import type { AssistantStatus } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/roles";
import { json } from "../../_auth";
import { identify, isAssistantOn } from "../_open";

/** Does this person get the assistant here, and which one? */
export async function GET(req: NextRequest) {
  const gate = await identify(req);
  if ("error" in gate) return gate.error;
  const status: AssistantStatus = {
    isOn: await isAssistantOn(gate),
    role: gate.role,
  };
  return json({ success: true, data: status });
}
