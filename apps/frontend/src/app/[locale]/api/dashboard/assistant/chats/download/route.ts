import type { NextRequest } from "next/server";
import {
  chatsAsText,
  talkedAbout,
} from "@com.synergy/frontend-backend-dashboard/assistant/pastChats";
import { assistantRoute } from "../../../_company";
import { failed } from "../../../_submitWrite";
import { readableNames } from "../../_chats";
import { identify } from "../../_open";

/**
 * All own conversations as a text file: what the company keeps about a
 * person here, in their own hands. Also when the assistant is switched off.
 */
async function handleGet(req: NextRequest) {
  const gate = await identify(req);
  if ("error" in gate) return gate.error;
  const { ownerId } = gate.place;
  try {
    const names = await readableNames(gate, await talkedAbout(ownerId));
    return new Response(await chatsAsText(ownerId, names), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": 'attachment; filename="Gespraeche.txt"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = assistantRoute(handleGet);
