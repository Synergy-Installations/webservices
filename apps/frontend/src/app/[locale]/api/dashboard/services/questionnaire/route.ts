import { NextRequest } from "next/server";
import { readDefinition } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  createForm,
  findForm,
} from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import { parseFormName } from "@com.synergy/frontend-backend-dashboard/forms/formView";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import {
  combineForms,
  type FormPart,
} from "@com.synergy/frontend-backend-dashboard/services/combineForms";
import { loadServices } from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import { serviceStarter } from "@com.synergy/frontend-backend-dashboard/services/starters";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import { requireFeature } from "../../_features";
import { refuseWithoutRoom } from "../../_limits";
import {
  formsContext,
  openForms,
  recordForm,
  toDetails,
} from "../../_questionnaires";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { refuse } from "../../settings/_settings";

/**
 * { name, keys }: a new questionnaire for these services, a copy of theirs or
 * of what comes along. For several it first asks „Was brauchen Sie?“ and then
 * only for what was chosen. Nothing is online before somebody puts it there.
 */
async function handlePost(req: NextRequest) {
  const gate = await openForms(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("services");
  if (off) return off;
  try {
    const body = await readJsonBody(req);
    const input = isObject(body) ? body : {};
    const name = parseFormName(input.name);
    if ("error" in name) return refuse({ name: name.error });
    const keys = Array.isArray(input.keys) ? input.keys : [];
    const services = (await loadServices()).filter(({ key }) =>
      keys.includes(key)
    );
    if (!services.length || services.length !== new Set(keys).size) {
      return badRequest("Bitte mindestens eine Leistung wählen.");
    }
    const parts: FormPart[] = await Promise.all(
      services.map(async (service) => {
        const { formId, starter } = service.questionnaire;
        const form = formId ? await findForm(formId) : null;
        return {
          service,
          definition: form
            ? readDefinition(form.draft)
            : serviceStarter(starter),
        };
      })
    );
    const combined =
      parts.length === 1
        ? { definition: readDefinition(parts[0].definition) }
        : combineForms(parts);
    if ("error" in combined) return badRequest(combined.error);
    const full = await refuseWithoutRoom("questionnaires");
    if (full) return full;
    const { websites } = await formsContext(req);
    const form = await createForm({
      name: name.value,
      definition: combined.definition,
      websites,
    });
    await recordForm(gate.ctx, form, "create", [
      { key: "Name", before: null, after: form.name },
    ]);
    return json({ success: true, data: toDetails(form) }, 201);
  } catch (error) {
    return failed(error);
  }
}

export const POST = companyRoute(handlePost);
