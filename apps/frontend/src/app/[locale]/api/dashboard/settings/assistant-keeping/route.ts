import type { NextRequest } from "next/server";
import {
  type AssistantKeeping,
  isKeepRule,
  KEEP_NAMES,
} from "@com.synergy/frontend-backend-dashboard/assistant/keeping";
import {
  applyKeeping,
  countWithKeeping,
  readKeeping,
  saveKeeping,
} from "@com.synergy/frontend-backend-dashboard/assistant/keepingStore";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import { askFirst } from "../../_keeping";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { recordSettings } from "../_settings";

/** How long this company keeps conversations with the assistant. */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  try {
    return json({ success: true, data: await readKeeping() });
  } catch (error) {
    return failed(error);
  }
}

function readBody(body: unknown): AssistantKeeping | null {
  if (!isObject(body)) return null;
  const { projects, others } = body;
  return isKeepRule(projects) && isKeepRule(others) && others !== "project"
    ? { projects, others }
    : null;
}

/**
 * { projects, others, confirmed? }. Shorter than before only with the number
 * of conversations that go at once as `confirmed`; it is counted again here,
 * and if it is another one by now, the page asks again.
 */
async function handlePut(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const body = await readJsonBody(req);
  const next = readBody(body);
  if (!isObject(body) || !next) return badRequest();
  try {
    const before = await readKeeping();
    const count = await countWithKeeping(next);
    if (count !== null && body.confirmed !== count) return askFirst(count);
    await saveKeeping(next);
    await recordSettings(gate.ctx, "assistantKeeping", [
      {
        key: "Gespräche zu einem Projekt behalten",
        before: KEEP_NAMES[before.projects],
        after: KEEP_NAMES[next.projects],
      },
      {
        key: "Andere Gespräche behalten",
        before: KEEP_NAMES[before.others],
        after: KEEP_NAMES[next.others],
      },
    ]);
    // What does not fit in now follows within the hour.
    await applyKeeping();
    return json({ success: true, data: next });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
// Not for helpers of the platform: it decides what other people lose.
export const PUT = companyRoute(handlePut, { ownOnly: true });
