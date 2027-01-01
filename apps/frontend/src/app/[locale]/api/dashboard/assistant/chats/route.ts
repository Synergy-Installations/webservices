import type { NextRequest } from "next/server";
import { json } from "../../_auth";
import { assistantRoute } from "../../_company";
import { failed } from "../../_submitWrite";
import { ownChats } from "../_chats";
import { openAssistant } from "../_open";

/**
 * „Frühere Gespräche“: only the own ones. `?search=` looks at what both have
 * said, `?before=` is `next` of the page before, `?submitId=` is where the
 * person is, like for the conversation itself.
 */
async function handleGet(req: NextRequest) {
  const gate = await openAssistant(req);
  if ("error" in gate) return gate.error;
  const { searchParams } = req.nextUrl;
  const before = new Date(searchParams.get("before") ?? "");
  try {
    return json({
      success: true,
      data: await ownChats(gate, {
        search: (searchParams.get("search") ?? "").slice(0, 200),
        before: Number.isNaN(before.getTime()) ? null : before,
      }),
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = assistantRoute(handleGet);
