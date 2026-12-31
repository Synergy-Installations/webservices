import { NextRequest } from "next/server";
import { canManageContacts } from "@com.synergy/frontend-backend-dashboard/access";
import {
  fieldsFor,
  mayChangeField,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import { loadValues } from "@com.synergy/frontend-backend-dashboard/builder/customValueStore";
import { loadSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import { loadContactDetails } from "@com.synergy/frontend-backend-dashboard/daily/contactDetails";
import {
  changedFields,
  contactName,
  parseContact,
} from "@com.synergy/frontend-backend-dashboard/daily/contacts";
import { saveContact } from "@com.synergy/frontend-backend-dashboard/daily/contactStore";
import { isFeatureOn } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { visibleValues } from "../../_customFields";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { refuse } from "../../partners/_prices";
import { notFound, readJsonBody } from "../../_submitWrite";
import { contactFailed, openContact, recordContact } from "../_contacts";

type Params = { params: { contactId: string } };

/** A contact with its projects, offers, invoices and messages. */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openContact(req, params.contactId, "read");
  if ("error" in gate) return gate.error;
  const { ctx, stored } = gate;
  try {
    const person = ctx.isAdmin ? "admin" : "office";
    const mayChange = canManageContacts(ctx);
    const [details, setup, values] = await Promise.all([
      loadContactDetails(ctx, stored._id),
      isFeatureOn("ownFields").then((on) =>
        on ? loadSetup("customFields") : { fields: [] }
      ),
      loadValues("contact", stored._id),
    ]);
    const fields = fieldsFor(setup, "contact", person);
    return json({
      success: true,
      data: {
        ...stored,
        name: contactName(stored.contact),
        mayChange,
        mayDelete: ctx.isAdmin,
        ...details,
        own: {
          fields: fields.map((field) => ({
            ...field,
            mayChange: mayChange && mayChangeField(field, person),
          })),
          values: visibleValues(fields, values),
        },
      },
    });
  } catch (error) {
    return contactFailed(error);
  }
}

async function handlePut(req: NextRequest, { params }: Params) {
  const gate = await openContact(req, params.contactId, "write");
  if ("error" in gate) return gate.error;
  const parsed = parseContact(await readJsonBody(req));
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const { _id, contact } = gate.stored;
    if (!(await saveContact(_id, parsed.value))) return notFound();
    const changed = changedFields(contact, parsed.value);
    if (changed.length) {
      await recordContact(
        gate.ctx,
        _id,
        "update",
        "Geändert",
        changed.join(", ")
      );
    }
    return json({ success: true });
  } catch (error) {
    return contactFailed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
