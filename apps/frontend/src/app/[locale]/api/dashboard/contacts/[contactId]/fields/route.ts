import { NextRequest } from "next/server";
import {
  fieldsFor,
  parseValues,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import { saveValues } from "@com.synergy/frontend-backend-dashboard/builder/customValueStore";
import { loadSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { refuse } from "../../../partners/_prices";
import { readJsonBody } from "../../../_submitWrite";
import { contactFailed, openContact, recordContact } from "../../_contacts";

/** Saves some of the own fields of a contact: { values }. */
async function handlePut(
  req: NextRequest,
  { params }: { params: { contactId: string } }
) {
  const gate = await openContact(req, params.contactId, "write");
  if ("error" in gate) return gate.error;
  const off = await requireFeature("ownFields");
  if (off) return off;
  try {
    const { ctx, stored } = gate;
    const person = ctx.isAdmin ? "admin" : "office";
    const fields = fieldsFor(
      await loadSetup("customFields"),
      "contact",
      person
    );
    const body = await readJsonBody(req);
    const parsed = parseValues(
      fields,
      person,
      isObject(body) ? body.values : null
    );
    if ("errors" in parsed) return refuse(parsed.errors);
    await saveValues(
      { target: "contact", targetId: stored._id, submitId: null },
      parsed.values
    );
    const names = fields
      .filter(({ id }) => id in parsed.values)
      .map(({ label }) => label);
    if (names.length) {
      await recordContact(
        ctx,
        stored._id,
        "update",
        "Geändert",
        names.join(", ")
      );
    }
    return json({ success: true });
  } catch (error) {
    return contactFailed(error);
  }
}

export const PUT = companyRoute(handlePut);
