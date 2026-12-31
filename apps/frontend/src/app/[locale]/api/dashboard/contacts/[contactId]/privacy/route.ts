import { NextRequest } from "next/server";
import {
  forgetContact,
  privacyPdf,
  privacyReport,
} from "@com.synergy/frontend-backend-dashboard/daily/contactPrivacy";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { pdfFailed, pdfResponse } from "../../../_pdf";
import { forbidden, readJsonBody } from "../../../_submitWrite";
import { contactFailed, openContact, recordContact } from "../../_contacts";

export const maxDuration = 60;

type Params = { params: { contactId: string } };

/** What is kept about the person; ?format=pdf: as a letter to them. */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openContact(req, params.contactId, "write");
  if ("error" in gate) return gate.error;
  if (req.nextUrl.searchParams.get("format") !== "pdf") {
    try {
      return json({ success: true, data: await privacyReport(gate.stored) });
    } catch (error) {
      return contactFailed(error);
    }
  }
  try {
    const bytes = await privacyPdf(gate.stored, req.nextUrl.origin);
    await recordContact(
      gate.ctx,
      gate.stored._id,
      "update",
      "Auskunft erstellt",
      "ja"
    );
    return pdfResponse(bytes, "Auskunft.pdf");
  } catch (error) {
    return pdfFailed(error);
  }
}

/** { withProjects }: deletes the contact, and its Anfragen if asked to. */
async function handleDelete(req: NextRequest, { params }: Params) {
  const gate = await openContact(req, params.contactId, "write");
  if ("error" in gate) return gate.error;
  if (!gate.ctx.isAdmin) return forbidden("Kontakte löschen nur Admins.");
  const body = await readJsonBody(req);
  try {
    const result = await forgetContact(gate.stored, {
      withProjects: isObject(body) && body.withProjects === true,
    });
    await recordContact(
      gate.ctx,
      gate.stored._id,
      "delete",
      "Gelöscht",
      `${result.deleted} Anfragen gelöscht, ${result.kept.length} aufbewahrt`
    );
    return json({ success: true, data: result });
  } catch (error) {
    return contactFailed(error);
  }
}

export const GET = companyRoute(handleGet, { costs: "export" });
export const DELETE = companyRoute(handleDelete, { ownOnly: true });
