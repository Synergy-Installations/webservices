import { NextRequest } from "next/server";
import { slugHost } from "@com.synergy/frontend-backend-dashboard/companies/addressRules";
import { changeSlug } from "@com.synergy/frontend-backend-dashboard/companies/addressStore";
import { currentCompanyId } from "@com.synergy/frontend-backend-dashboard/platform/companyContext";
import { parseSlug } from "@com.synergy/frontend-backend-dashboard/platform/companyRules";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { recordChanges } from "../../_audit";
import { json, requireAdmin } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { failed, readJsonBody } from "../../_submitWrite";
import { refuse } from "../_settings";
import { answerAddress } from "./_answer";

const SLUG_ERRORS = {
  SLUG_TAKEN: "Dieses Kürzel ist vergeben. Bitte ein anderes wählen.",
  TOO_MANY_CHANGES:
    "Sie haben die Adresse zuletzt mehrmals geändert. Damit alte Links weiter funktionieren, geht das erst in ein paar Wochen wieder.",
};

/** Where people open the dashboard of this company. Admins only. */
async function handleGet(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("companyAddresses");
  if (off) return off;
  try {
    return await answerAddress();
  } catch (error) {
    return failed(error);
  }
}

/** `{ slug }`: another `<slug>.synergie.cc`. */
async function handlePut(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const { ctx } = gate;
  const off = await requireFeature("companyAddresses");
  if (off) return off;
  if (ctx.isOperator) return json({ success: false, error: "Not found" }, 404);
  const body = await readJsonBody(req);
  const slug = parseSlug(isObject(body) ? body.slug : null);
  if ("error" in slug) return refuse({ slug: slug.error });
  try {
    const changed = await changeSlug(slug.value);
    if ("error" in changed) return refuse({ slug: SLUG_ERRORS[changed.error] });
    if (changed.before !== slug.value) {
      await recordChanges(
        ctx,
        { entityType: "companyAddress", entityId: currentCompanyId() },
        "update",
        "value",
        [
          {
            key: "Adresse",
            before: changed.before && slugHost(changed.before),
            after: slugHost(slug.value),
          },
        ],
        slugHost(slug.value)
      );
    }
    return await answerAddress();
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut, { ownOnly: true });
