import { NextRequest } from "next/server";
import { readDefinition } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  createForm,
  findForm,
  listForms,
} from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import { parseFormName } from "@com.synergy/frontend-backend-dashboard/forms/formView";
import {
  isStarterKey,
  starterDefinition,
} from "@com.synergy/frontend-backend-dashboard/forms/starters";
import { json } from "../_auth";
import { companyRoute } from "../_company";
import { refuseWithoutRoom } from "../_limits";
import {
  formsContext,
  openForms,
  recordForm,
  toDetails,
  withKnownPeople,
} from "../_questionnaires";
import { failed, notFound, readJsonBody } from "../_submitWrite";
import { refuse } from "../settings/_settings";

/** Every questionnaire of the company, and what holds for all of them. */
async function handleGet(req: NextRequest) {
  const gate = await openForms(req);
  if ("error" in gate) return gate.error;
  try {
    const [forms, context] = await Promise.all([
      listForms(),
      formsContext(req),
    ]);
    return json({ success: true, data: { forms, context } });
  } catch (error) {
    return failed(error);
  }
}

/**
 * A new one: { name, starter? }, a copy: { name, copyOf }, or with content the
 * assistant prepared: { name, draft }.
 */
async function handlePost(req: NextRequest) {
  const gate = await openForms(req);
  if ("error" in gate) return gate.error;
  try {
    const body = (await readJsonBody(req)) as {
      name?: unknown;
      starter?: unknown;
      copyOf?: unknown;
      draft?: unknown;
    } | null;
    const name = parseFormName(body?.name);
    if ("error" in name) return refuse({ name: name.error });
    const original =
      typeof body?.copyOf === "string" ? await findForm(body.copyOf) : null;
    if (body?.copyOf && !original) return notFound();
    const full = await refuseWithoutRoom("questionnaires");
    if (full) return full;

    const { websites } = await formsContext(req);
    const form = await createForm({
      name: name.value,
      definition: original
        ? readDefinition(original.draft)
        : body?.draft
          ? await withKnownPeople(readDefinition(body.draft))
          : starterDefinition(
              isStarterKey(body?.starter) ? body.starter : null
            ),
      websites: original?.websites ?? websites,
    });
    await recordForm(gate.ctx, form, "create", [
      { key: "Name", before: null, after: form.name },
    ]);
    return json({ success: true, data: toDetails(form) }, 201);
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
