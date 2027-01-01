import type { NextRequest } from "next/server";
import { listForOffice } from "@com.synergy/frontend-backend-dashboard/assistant/officeReads";
import { json } from "../../../_auth";
import { projectRoute } from "../../../_company";
import { failed } from "../../../_submitWrite";
import { namesOfOwners, openForOffice } from "../../../_officeChats";

/**
 * Conversations about the Anfrage the office may read (switch
 * `assistantOfficeReads`): who and when, not yet what was said.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const gate = await openForOffice(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    const chats = await listForOffice(gate.submitId);
    const names = await namesOfOwners(chats.map(({ ownerId }) => ownerId));
    return json({
      success: true,
      data: chats.map((chat) => ({
        ...chat,
        name: names.get(chat.ownerId) ?? "",
      })),
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet, { ownOnly: true });
