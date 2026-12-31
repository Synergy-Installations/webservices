import { NextRequest } from "next/server";
import {
  parseRuleSetup,
  whenErrors,
} from "@com.synergy/frontend-backend-dashboard/builder/rules";
import { tryRule } from "@com.synergy/frontend-backend-dashboard/builder/tryRule";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json, requireAdmin } from "../../../_auth";
import { companyRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { badRequest, failed, readJsonBody } from "../../../_submitWrite";
import { refuse } from "../../_settings";

/**
 * „Ausprobieren“: { rule } as it is being typed. Says how often it would
 * have run in the last 30 days. Reads only, nothing is sent or changed.
 */
async function handlePost(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("automations");
  if (off) return off;
  const body = await readJsonBody(req);
  const rule = isObject(body) && isObject(body.rule) ? body.rule : null;
  if (!rule) return badRequest();
  // Only when it runs counts here; what it does may still be open.
  const parsed = parseRuleSetup({
    rules: [{ ...rule, name: "Probe", isOn: false }],
  });
  if ("errors" in parsed) return refuse(parsed.errors);
  const [asked] = parsed.value.rules;
  const errors = whenErrors(asked);
  if (Object.keys(errors).length) return refuse(errors);
  try {
    return json({ success: true, data: await tryRule(asked) });
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost, { costs: "overview" });
