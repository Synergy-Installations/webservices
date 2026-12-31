import { NextRequest } from "next/server";
import {
  deleteCompany,
  deletionPage,
} from "@com.synergy/frontend-backend-dashboard/companies/deletion";
import {
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { recordChanges } from "../../../../_audit";
import { json, requireUser } from "../../../../_auth";
import { operatorRoute } from "../../../../_company";
import { endCompanySignIn } from "../../../../_companySignIn";
import { requireFeature } from "../../../../_features";
import { failed, readJsonBody } from "../../../../_submitWrite";
import { refuse } from "../../../../settings/_settings";
import { notFound } from "../_company";

type Context = { params: { id: string } };

export const maxDuration = 60;
/** The rest is for the piece that is still running, and the answer. */
const BUDGET_MS = 35_000;

/** What would go and what stays, before anything happens. Only numbers. */
async function handleGet(_req: NextRequest, { params }: Context) {
  const off = await requireFeature("companyClosing");
  if (off) return off;
  try {
    const data = await deletionPage(params.id);
    return data ? json({ success: true, data }) : notFound();
  } catch (error) {
    return failed(error);
  }
}

/**
 * Deletes a piece of the company: `{ name }`, typed by hand. The page asks
 * again until `isDone`.
 */
async function handlePost(req: NextRequest, { params }: Context) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("companyClosing");
  if (off) return off;
  const body = await readJsonBody(req);
  try {
    const answer = await deleteCompany(
      params.id,
      { name: readText(isObject(body) ? body.name : ""), by: gate.ctx },
      { endSignIn: endCompanySignIn },
      BUDGET_MS
    );
    if (!answer) return notFound();
    if ("problem" in answer) {
      return answer.field
        ? refuse({ name: answer.problem })
        : json({ success: false, error: answer.problem }, 409);
    }
    const steps = [
      ...(answer.hasBegun ? ["Löschen begonnen"] : []),
      ...(answer.isDone ? ["Gelöscht"] : []),
    ];
    for (const step of steps) {
      await recordChanges(
        gate.ctx,
        { entityType: "company", entityId: params.id },
        "delete",
        "release",
        [{ key: "Daten der Firma", before: null, after: step }],
        answer.name
      );
    }
    return json({
      success: true,
      data: { isDone: answer.isDone, page: await deletionPage(params.id) },
    });
  } catch (error) {
    return failed(error);
  }
}

export const GET = operatorRoute(handleGet);
export const POST = operatorRoute(handlePost);
