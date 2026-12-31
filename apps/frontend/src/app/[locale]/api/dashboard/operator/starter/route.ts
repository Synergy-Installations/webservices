import { NextRequest } from "next/server";
import { makePackage } from "@com.synergy/frontend-backend-dashboard/builder/packages";
import { replaceArea } from "@com.synergy/frontend-backend-dashboard/builder/saveSetup";
import {
  PACKAGE_LIMITS,
  readPackage,
  type StarterSetup,
} from "@com.synergy/frontend-backend-dashboard/builder/setupPackage";
import { readStoredSetup } from "@com.synergy/frontend-backend-dashboard/builder/setupStore";
import { NEW_COMPANY_KINDS } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { json, requireUser } from "../../_auth";
import { operatorRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { actorOf, recordArea } from "../../_setup";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { refuse } from "../../settings/_settings";

/** Only what is needed to recognise them; the content stays here. */
const overview = (value: StarterSetup) =>
  Object.fromEntries(
    Object.entries(value).map(([kind, setup]) => [
      kind,
      setup && { name: setup.name, madeAt: setup.madeAt },
    ])
  );

/** What new companies of each kind begin with. */
async function handleGet() {
  const off = await requireFeature("companies");
  if (off) return off;
  try {
    const { value } = await readStoredSetup("starter");
    return json({ success: true, data: overview(value) });
  } catch (error) {
    return failed(error);
  }
}

/**
 * { kind, package }: the file for this kind, null for none, or "own" for how
 * the dashboard of the operator is set up right now.
 */
async function handlePut(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("companies");
  if (off) return off;
  const body = await readJsonBody(req);
  const sent = isObject(body) ? body : {};
  const kind = String(sent.kind ?? "") as keyof StarterSetup;
  if (!Object.prototype.hasOwnProperty.call(NEW_COMPANY_KINDS, kind)) {
    return badRequest();
  }
  try {
    const setup =
      sent.package === "own"
        ? await makePackage("Eigene Einstellungen")
        : sent.package === null ||
            JSON.stringify(sent.package ?? "").length > PACKAGE_LIMITS.size
          ? null
          : readPackage(sent.package);
    if (!setup && sent.package !== null) {
      return badRequest("Das ist keine Datei mit Einstellungen.");
    }
    const { value } = await readStoredSetup("starter");
    const next = { ...value, [kind]: setup };
    const answer = await replaceArea("starter", next, actorOf(gate.ctx));
    if ("errors" in answer) return refuse(answer.errors);
    await recordArea(gate.ctx, "starter", answer.changes);
    return json({ success: true, data: overview(next) });
  } catch (error) {
    return failed(error);
  }
}

export const GET = operatorRoute(handleGet);
export const PUT = operatorRoute(handlePut);
