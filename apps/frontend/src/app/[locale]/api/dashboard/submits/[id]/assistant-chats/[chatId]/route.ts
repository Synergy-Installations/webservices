import type { NextRequest } from "next/server";
import { readForOffice } from "@com.synergy/frontend-backend-dashboard/assistant/officeReads";
import { isDocumentId } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { recordChanges } from "../../../../_audit";
import { json } from "../../../../_auth";
import { projectRoute } from "../../../../_company";
import { failed, notFound } from "../../../../_submitWrite";
import { namesOfOwners, openForOffice } from "../../../../_officeChats";

/**
 * One of them, from where the notice was there. Every time somebody opens
 * one it goes into the Änderungsprotokoll first.
 */
async function handleGet(
  req: NextRequest,
  { params }: { params: { id: string; chatId: string } }
) {
  const gate = await openForOffice(req, params.id);
  if ("error" in gate) return gate.error;
  const { ctx, submitId } = gate;
  try {
    const chat =
      isDocumentId(params.chatId) &&
      (await readForOffice(submitId, params.chatId));
    if (!chat) return notFound();
    const name = (await namesOfOwners([chat.ownerId])).get(chat.ownerId) ?? "";
    await recordChanges(
      ctx,
      { entityType: "submit", entityId: submitId, submitId },
      "update",
      "value",
      [
        {
          key: "Gespräch mit dem Assistenten gelesen",
          before: null,
          after: name || "Ohne Namen",
        },
      ]
    );
    return json({ success: true, data: { ...chat, name } });
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet, { ownOnly: true });
