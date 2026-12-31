import { NextRequest } from "next/server";
import { parseContact } from "@com.synergy/frontend-backend-dashboard/daily/contacts";
import {
  contactTags,
  createContact,
  linkOpenSubmits,
  listContacts,
} from "@com.synergy/frontend-backend-dashboard/daily/contactStore";
import { json } from "../_auth";
import { companyRoute } from "../_company";
import { refuse } from "../partners/_prices";
import { readJsonBody } from "../_submitWrite";
import { contactFailed, openContacts, recordContact } from "./_contacts";

/** Anfragen from before are put to their contacts, some with every request. */
const LINKED_AT_ONCE = 150;

/**
 * ?q=…&tag=…&after=…: one page of the list, by name. `pending`: so many
 * Anfragen have no contact yet, ask again.
 */
async function handleGet(req: NextRequest) {
  const gate = await openContacts(req, "read");
  if ("error" in gate) return gate.error;
  const { searchParams } = req.nextUrl;
  const after = searchParams.get("after");
  try {
    const pending = after ? 0 : await linkOpenSubmits(LINKED_AT_ONCE);
    const [page, tags] = await Promise.all([
      listContacts({
        query: (searchParams.get("q") ?? "").slice(0, 200).trim(),
        tag: searchParams.get("tag") ?? "",
        after,
      }),
      contactTags(),
    ]);
    return json({ success: true, data: { ...page, tags, pending } });
  } catch (error) {
    return contactFailed(error);
  }
}

async function handlePost(req: NextRequest) {
  const gate = await openContacts(req, "write");
  if ("error" in gate) return gate.error;
  const parsed = parseContact(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const contactId = await createContact(parsed.value);
    await recordContact(gate.ctx, contactId, "create", "Angelegt", "von Hand");
    return json({ success: true, data: { _id: contactId } }, 201);
  } catch (error) {
    return contactFailed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
