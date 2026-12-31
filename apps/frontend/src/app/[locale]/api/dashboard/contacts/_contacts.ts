import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import {
  type AccessContext,
  canManageContacts,
  canSeeContacts,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  ContactError,
  findContact,
  type StoredContact,
} from "@com.synergy/frontend-backend-dashboard/daily/contactStore";
import { recordChanges } from "../_audit";
import { json, requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { refuse } from "../partners/_prices";
import { failed, forbidden, notFound } from "../_submitWrite";

/** Reading for who may read every Anfrage, writing for the office. */
export async function openContacts(
  req: NextRequest,
  action: "read" | "write"
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  const may = action === "read" ? canSeeContacts : canManageContacts;
  if (!may(gate.ctx)) return { error: forbidden() };
  const off = await requireFeature("contacts");
  return off ? { error: off } : gate;
}

/** The same for one contact of this company. */
export async function openContact(
  req: NextRequest,
  contactId: string,
  action: "read" | "write"
): Promise<
  { ctx: AccessContext; stored: StoredContact } | { error: Response }
> {
  const gate = await openContacts(req, action);
  if ("error" in gate) return gate;
  const stored = isValidObjectId(contactId)
    ? await findContact(contactId)
    : null;
  return stored ? { ...gate, stored } : { error: notFound() };
}

export const contactFailed = (error: unknown): Response =>
  error instanceof ContactError
    ? Object.keys(error.fields).length
      ? refuse(error.fields, error.message)
      : json({ success: false, error: error.message }, 409)
    : failed(error);

/** Without names or values: the log outlives the contact. */
export const recordContact = (
  ctx: AccessContext,
  contactId: string,
  action: "create" | "update" | "delete",
  key: string,
  after: string
): Promise<void> =>
  recordChanges(
    ctx,
    { entityType: "contact", entityId: contactId },
    action,
    "value",
    [{ key, before: null, after }]
  );
