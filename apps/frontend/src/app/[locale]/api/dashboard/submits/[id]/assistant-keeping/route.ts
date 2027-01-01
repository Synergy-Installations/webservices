import type { NextRequest } from "next/server";
import {
  canEditManualEntry,
  isSubmitOwner,
} from "@com.synergy/frontend-backend-dashboard/access";
import {
  isKeepRule,
  KEEP_NAMES,
} from "@com.synergy/frontend-backend-dashboard/assistant/keeping";
import {
  applyKeeping,
  countWithSubmitKeeping,
  readSubmitKeeping,
  saveSubmitKeeping,
} from "@com.synergy/frontend-backend-dashboard/assistant/keepingStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { recordChanges } from "../../../_audit";
import { json } from "../../../_auth";
import { projectRoute } from "../../../_company";
import {
  badRequest,
  failed,
  forbidden,
  openSubmitForWrite,
  readJsonBody,
} from "../../../_submitWrite";
import { askFirst } from "../../../_keeping";

type Params = { params: { id: string } };

/** Who runs the Anfrage: admins and members with „Rechte zuteilen“. */
async function open(req: NextRequest, id: string) {
  const gate = await openSubmitForWrite(req, id);
  if ("error" in gate) return gate;
  const { ctx, submit, getEmailAddresses } = gate;
  const isCustomer =
    !ctx.isAdmin && (await isSubmitOwner(submit, getEmailAddresses));
  return canEditManualEntry(ctx, submit, isCustomer)
    ? gate
    : { error: forbidden() };
}

/** „Gespräche behalten“ in the menu of the Anfrage. */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await open(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    return json({
      success: true,
      data: await readSubmitKeeping(gate.submitId),
    });
  } catch (error) {
    return failed(error);
  }
}

/** { own, confirmed? }; null: as in the company. Asks like the settings. */
async function handlePut(req: NextRequest, { params }: Params) {
  const gate = await open(req, params.id);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  if (!isObject(body)) return badRequest();
  const { own, confirmed } = body;
  if (own !== null && !isKeepRule(own)) return badRequest();
  const { ctx, submitId } = gate;
  try {
    const before = await readSubmitKeeping(submitId);
    const count = await countWithSubmitKeeping(submitId, own);
    if (count !== null && confirmed !== count) return askFirst(count);
    await saveSubmitKeeping(submitId, own);
    const nameOf = (rule: typeof own) =>
      rule ? KEEP_NAMES[rule] : "Wie in der Firma";
    await recordChanges(
      ctx,
      { entityType: "submit", entityId: submitId, submitId },
      "update",
      "setting",
      [
        {
          key: "Gespräche mit dem Assistenten behalten",
          before: nameOf(before.own),
          after: nameOf(own),
        },
      ]
    );
    await applyKeeping();
    return json({ success: true, data: { ...before, own } });
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet);
// Not for helpers of the platform: it decides what other people lose.
export const PUT = projectRoute(handlePut, { ownOnly: true });
