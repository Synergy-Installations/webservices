import { NextRequest } from "next/server";
import type { AccessContext } from "@com.synergy/frontend-backend-dashboard/access";
import { withHistory } from "@com.synergy/frontend-backend-dashboard/builder/history";
import {
  companyChanges,
  COMPANY_FIELDS,
  parseCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/company";
import {
  loadCompany,
  saveCompany,
} from "@com.synergy/frontend-backend-dashboard/platform/companyStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json, requireAdmin } from "../../_auth";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { recordSettings, refuse } from "../_settings";
import { companyRoute } from "../../_company";

/** Letterhead and footer of the PDFs. Admins only. */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await loadCompany() });
  } catch (error) {
    return failed(error);
  }
}

async function store(ctx: AccessContext, body: unknown): Promise<Response> {
  const parsed = parseCompany(body);
  if ("errors" in parsed) return refuse(parsed.errors);
  try {
    const changes = await withHistory("company", ctx.dbUserId, async () =>
      companyChanges(await saveCompany(parsed.value), parsed.value)
    );
    await recordSettings(ctx, "company", changes);
    return json({ success: true, data: await loadCompany() });
  } catch (error) {
    return failed(error);
  }
}

async function handlePut(req: NextRequest) {
  const gate = await requireAdmin(req);
  return "error" in gate
    ? gate.error
    : store(gate.ctx, await readJsonBody(req));
}

/** Only on the page, where somebody types them in. */
const ONLY_BY_HAND: readonly string[] = ["bank", "iban", "bic", "uid"];

/** Some of the fields, the others stay: for the assistant. No bank data. */
async function handlePatch(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;

  const body = await readJsonBody(req);
  const isFine =
    isObject(body) &&
    Object.keys(body).every(
      (field) => field in COMPANY_FIELDS && !ONLY_BY_HAND.includes(field)
    );
  if (!isFine) return badRequest();
  try {
    return await store(gate.ctx, { ...(await loadCompany()), ...body });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
export const PATCH = companyRoute(handlePatch);
