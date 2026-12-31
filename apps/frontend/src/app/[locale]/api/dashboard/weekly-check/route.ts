import { NextRequest } from "next/server";
import {
  AccessContext,
  canSeePrices,
  isOfficeStaff,
} from "@com.synergy/frontend-backend-dashboard/access";
import { parseNote } from "@com.synergy/frontend-backend-dashboard/closing/weeklyCheck";
import {
  deleteCheckNote,
  loadWeeklyCheck,
  saveCheckNote,
  WeeklyCheck,
} from "@com.synergy/frontend-backend-dashboard/closing/weeklyCheckRun";
import {
  isObject,
  readText,
  todayInVienna,
} from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { getClerkEmailAddresses, json, requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { readableSubmitsFilter } from "../_readableSubmits";
import { badRequest, failed, forbidden, readJsonBody } from "../_submitWrite";
import { companyRoute } from "../_company";

async function open(
  req: NextRequest
): Promise<{ ctx: AccessContext } | { error: Response }> {
  const gate = await requireUser(req);
  if ("error" in gate) return gate;
  if (!isOfficeStaff(gate.ctx)) return { error: forbidden() };
  const off = await requireFeature("weeklyCheck");
  return off ? { error: off } : gate;
}

/** Only about the Anfragen the user may read; prices only with the right. */
const load = async (ctx: AccessContext): Promise<WeeklyCheck> =>
  loadWeeklyCheck({
    readable: await readableSubmitsFilter(ctx, () =>
      getClerkEmailAddresses(ctx.userId)
    ),
    withPrices: canSeePrices(ctx),
  });

const answer = async (ctx: AccessContext) =>
  json({ success: true, data: await load(ctx) });

async function handleGet(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  try {
    return await answer(gate.ctx);
  } catch (error) {
    return failed(error);
  }
}

/** { key, kind: "done" } or { key, kind: "ignore", until } */
async function handlePost(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  try {
    const { open: entries, hidden } = await load(gate.ctx);
    const parsed = parseNote(body, [...entries, ...hidden], todayInVienna());
    if ("error" in parsed) return badRequest(parsed.error);
    await saveCheckNote(parsed.value, parsed.entry.submitId, gate.ctx.dbUserId);
    return await answer(gate.ctx);
  } catch (error) {
    return failed(error);
  }
}

/** { key }: shows a hidden entry again. */
async function handleDelete(req: NextRequest) {
  const gate = await open(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const key = isObject(body) ? readText(body.key) : "";
  try {
    const { hidden } = await load(gate.ctx);
    if (!hidden.some((entry) => entry.key === key)) {
      return badRequest("Diesen Punkt gibt es nicht mehr. Bitte neu laden.");
    }
    await deleteCheckNote(key);
    return await answer(gate.ctx);
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet, { costs: "overview" });
export const POST = companyRoute(handlePost);
export const DELETE = companyRoute(handleDelete);
