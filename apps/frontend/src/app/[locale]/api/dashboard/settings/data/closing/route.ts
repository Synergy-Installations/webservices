import { NextRequest } from "next/server";
import { MAX_CLOSING_REASON } from "@com.synergy/frontend-backend-dashboard/companies/closing";
import {
  askToClose,
  closingPage,
  takeBackClosing,
  tellAboutClosing,
} from "@com.synergy/frontend-backend-dashboard/companies/closingStore";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { personLabel } from "@com.synergy/frontend-backend-dashboard/invitations";
import {
  isObject,
  readText,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { recordChanges } from "../../../_audit";
import { json, loadDbUser } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { failed, notFound, readJsonBody } from "../../../_submitWrite";
import { requireOwnAdmin } from "../_data";

/** „Firma schließen“: is it asked for, and what goes and what stays. */
async function handleGet(req: NextRequest) {
  const gate = await requireOwnAdmin(req, "companyClosing");
  if ("error" in gate) return gate.error;
  return answer();
}

async function answer(status = 200) {
  try {
    const data = await closingPage();
    return data ? json({ success: true, data }, status) : notFound();
  } catch (error) {
    return failed(error);
  }
}

/** Asks for it: `{ reason }`. Until the time is over nothing changes. */
async function handlePost(req: NextRequest) {
  const gate = await requireOwnAdmin(req, "companyClosing");
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const reason = readText(isObject(body) ? body.reason : "").slice(
    0,
    MAX_CLOSING_REASON
  );
  try {
    const asked = await askToClose(gate.ctx.dbUserId, reason);
    if (!asked) return notFound();
    if ("problem" in asked) {
      return json({ success: false, error: asked.problem }, 409);
    }
    if (asked.isNew) await noteAndTell(gate.ctx, asked.deleteFrom, req);
    return answer(201);
  } catch (error) {
    return failed(error);
  }
}

/** They thought again; any admin of the company may. */
async function handleDelete(req: NextRequest) {
  const gate = await requireOwnAdmin(req, "companyClosing");
  if ("error" in gate) return gate.error;
  try {
    if (await takeBackClosing()) await noteAndTell(gate.ctx, null, req);
    return answer();
  } catch (error) {
    return failed(error);
  }
}

async function noteAndTell(
  ctx: AccessContext,
  deleteFrom: Date | null,
  req: NextRequest
): Promise<void> {
  const { id, name } = ctx.company;
  await recordChanges(
    ctx,
    { entityType: "company", entityId: id },
    "update",
    "release",
    [
      {
        key: "Firma schließen",
        before: null,
        after: deleteFrom ? "Beantragt" : "Zurückgenommen",
      },
    ],
    name
  );
  await tellAboutClosing(
    { id, name },
    { by: personLabel(await loadDbUser(ctx.userId)), deleteFrom },
    req.nextUrl.origin
  );
}

export const GET = companyRoute(handleGet, { inClosed: true });
// Whoever only reads or is closed already may still want everything deleted.
export const POST = companyRoute(handlePost, {
  inReadOnly: true,
  inClosed: true,
  ownOnly: true,
});
export const DELETE = companyRoute(handleDelete, {
  inReadOnly: true,
  inClosed: true,
  ownOnly: true,
});
