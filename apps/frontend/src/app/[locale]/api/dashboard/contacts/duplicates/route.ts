import { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import {
  contactName,
  findDuplicates,
} from "@com.synergy/frontend-backend-dashboard/daily/contacts";
import {
  contactsToCompare,
  setApart,
} from "@com.synergy/frontend-backend-dashboard/daily/contactStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { badRequest, readJsonBody } from "../../_submitWrite";
import { contactFailed, openContacts } from "../_contacts";

const SHOWN = 50;

/** Contacts that could be the same person, the surest first. */
async function handleGet(req: NextRequest) {
  const gate = await openContacts(req, "write");
  if ("error" in gate) return gate.error;
  try {
    const contacts = await contactsToCompare();
    const byId = new Map(contacts.map((entry) => [entry._id, entry]));
    const groups = findDuplicates(contacts);
    return json({
      success: true,
      data: {
        total: groups.length,
        groups: groups.slice(0, SHOWN).map(({ reason, ids }) => ({
          reason,
          contacts: ids.map((id) => {
            const { emails, phones, addresses, ...contact } = byId.get(id)!;
            return {
              _id: id,
              name: contactName({ ...contact, emails, phones, addresses }),
              emails,
              phones,
              addresses: addresses.map(({ text }) => text),
            };
          }),
        })),
      },
    });
  } catch (error) {
    return contactFailed(error);
  }
}

/** { ids }: these are not the same. */
async function handlePost(req: NextRequest) {
  const gate = await openContacts(req, "write");
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const ids = isObject(body) && Array.isArray(body.ids) ? body.ids : [];
  if (
    ids.length < 2 ||
    ids.length > 50 ||
    !ids.every((id) => isValidObjectId(id))
  ) {
    return badRequest();
  }
  try {
    await setApart(ids.map(String));
    return json({ success: true });
  } catch (error) {
    return contactFailed(error);
  }
}

export const GET = companyRoute(handleGet, { costs: "overview" });
export const POST = companyRoute(handlePost);
