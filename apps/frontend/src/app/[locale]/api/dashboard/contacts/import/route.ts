import { NextRequest } from "next/server";
import {
  countImportStates,
  parseContactImport,
  planContactImport,
} from "@com.synergy/frontend-backend-dashboard/daily/contactImport";
import {
  applyContactImport,
  contactsByEmail,
  normalizedEmails,
} from "@com.synergy/frontend-backend-dashboard/daily/contactStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { recordChanges } from "../../_audit";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { badRequest, readJsonBody } from "../../_submitWrite";
import { contactFailed, openContacts } from "../_contacts";

export const maxDuration = 60;

/**
 * { kind, content, mapping, tag, apply }: without `apply` only what would
 * happen, and nothing is stored.
 */
async function handlePost(req: NextRequest) {
  const gate = await openContacts(req, "write");
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const parsed = parseContactImport(body);
  if ("error" in parsed) return badRequest(parsed.error);
  const { table, mapping } = parsed.value;
  const column = mapping.email ? table.columns.indexOf(mapping.email) : -1;
  try {
    const emails = normalizedEmails(
      table.rows.flatMap(({ cells }) => (cells[column] ?? "").split(/[;,\s]+/))
    );
    const plan = planContactImport(parsed.value, await contactsByEmail(emails));
    if (!isObject(body) || body.apply !== true) {
      return json({ success: true, data: { rows: plan.rows, applied: null } });
    }
    const applied = await applyContactImport(plan.actions);
    await recordChanges(
      gate.ctx,
      { entityType: "contact", entityId: gate.ctx.dbUserId },
      "create",
      "value",
      [
        {
          key: "Kontakte eingelesen",
          before: null,
          after: `${applied.created} neu, ${applied.added} ergänzt`,
        },
      ],
      "Liste"
    );
    return json({
      success: true,
      data: {
        rows: plan.rows,
        applied: { ...countImportStates(plan.rows), ...applied },
      },
    });
  } catch (error) {
    return contactFailed(error);
  }
}

export const POST = companyRoute(handlePost, { costs: "import" });
