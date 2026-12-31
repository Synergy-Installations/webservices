import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import {
  mergeContacts,
  undoMerge,
} from "@com.synergy/frontend-backend-dashboard/daily/contactStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { badRequest, readJsonBody } from "../../../_submitWrite";
import { contactFailed, openContact, recordContact } from "../../_contacts";

/**
 * { others }: these go up in this contact. { undo }: this one is taken out
 * again.
 */
async function handlePost(
  req: NextRequest,
  { params }: { params: { contactId: string } }
) {
  const gate = await openContact(req, params.contactId, "write");
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const { others, undo } = (isObject(body) ? body : {}) as {
    others?: unknown;
    undo?: unknown;
  };
  const { _id } = gate.stored;
  try {
    if (isValidObjectId(undo)) {
      await undoMerge(_id, String(undo));
      await recordContact(gate.ctx, _id, "update", "Getrennt", "Ein Kontakt");
      return json({ success: true });
    }
    const ids = Array.isArray(others) ? others.map(String) : [];
    if (
      !ids.length ||
      ids.length > 20 ||
      !ids.every((id) => isValidObjectId(id))
    ) {
      return badRequest();
    }
    for (const id of ids) await mergeContacts(_id, id, gate.ctx.dbUserId);
    await recordContact(
      gate.ctx,
      _id,
      "update",
      "Zusammengeführt",
      ids.length === 1 ? "Mit einem Kontakt" : `Mit ${ids.length} Kontakten`
    );
    return json({ success: true });
  } catch (error) {
    return contactFailed(error);
  }
}

export const POST = companyRoute(handlePost);
