import { NextRequest } from "next/server";
import { readDefinition } from "@com.synergy/frontend-backend-dashboard/forms/definition";
import {
  deleteForm,
  saveForm,
} from "@com.synergy/frontend-backend-dashboard/forms/formStore";
import {
  parseFormName,
  parseFormSlug,
} from "@com.synergy/frontend-backend-dashboard/forms/formView";
import { featureConfig } from "@com.synergy/frontend-backend-dashboard/platform/featureStore";
import { shownCompany } from "../../../../../../lib/publicForms/ownFormPage";
import { allPv } from "../../../../../../lib/publicForms/ownFormPv";
import { json } from "../../_auth";
import { companyRoute } from "../../_company";
import {
  formChoices,
  formsContext,
  openForm,
  recordForm,
  refuseSave,
  toDetails,
  withKnownPeople,
} from "../../_questionnaires";
import { badRequest, failed, readJsonBody } from "../../_submitWrite";
import { refuse } from "../../settings/_settings";

type Params = { params: { id: string } };

/** The draft, with everything the editor offers to choose from. */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openForm(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    const [context, choices, company, { maxFileMb }] = await Promise.all([
      formsContext(req),
      formChoices(),
      shownCompany(),
      featureConfig("questionnaires"),
    ]);
    return json({
      success: true,
      data: {
        form: toDetails(gate.form),
        context,
        choices,
        company: { ...company, privacyUrl: context.privacyUrl },
        maxFileMb,
        pv: context.hasPv ? await allPv() : null,
      },
    });
  } catch (error) {
    return failed(error);
  }
}

/**
 * Saves the draft: { version, draft?, name?, slug?, websites? }. Nothing of
 * it is seen outside until it is published, but for the address and the
 * websites, which count at once.
 */
async function handlePut(req: NextRequest, { params }: Params) {
  const gate = await openForm(req, params.id);
  if ("error" in gate) return gate.error;
  const { ctx, form } = gate;
  try {
    const body = (await readJsonBody(req)) as Record<string, unknown> | null;
    if (typeof body?.version !== "number") return badRequest();
    const fields: Record<string, string> = {};
    const name = body.name === undefined ? undefined : parseFormName(body.name);
    const slug = body.slug === undefined ? undefined : parseFormSlug(body.slug);
    if (name && "error" in name) fields.name = name.error;
    if (slug && "error" in slug) fields.slug = slug.error;
    if (Object.keys(fields).length) return refuse(fields);

    const { websites: listed } = await formsContext(req);
    const websites = Array.isArray(body.websites)
      ? listed.filter((origin) => (body.websites as unknown[]).includes(origin))
      : undefined;
    const result = await saveForm(params.id, body.version, {
      ...(name && "value" in name ? { name: name.value } : {}),
      ...(slug && "value" in slug ? { slug: slug.value } : {}),
      ...(websites ? { websites } : {}),
      ...(body.draft === undefined
        ? {}
        : { draft: await withKnownPeople(readDefinition(body.draft)) }),
    });
    if ("error" in result) return refuseSave(result);
    // The draft itself is logged when it goes online.
    const changes = [
      { key: "Name", before: form.name, after: result.form.name },
      { key: "Adresse", before: form.slug, after: result.form.slug },
      {
        key: "Websites",
        before: form.websites ?? [],
        after: result.form.websites,
      },
    ].filter(
      ({ before, after }) => JSON.stringify(before) !== JSON.stringify(after)
    );
    if (changes.length) await recordForm(ctx, result.form, "update", changes);
    return json({ success: true, data: toDetails(result.form) });
  } catch (error) {
    return failed(error);
  }
}

/** Only one that never was online; the others can be retired. */
async function handleDelete(req: NextRequest, { params }: Params) {
  const gate = await openForm(req, params.id);
  if ("error" in gate) return gate.error;
  try {
    if (!(await deleteForm(params.id))) {
      return badRequest(
        "Dieser Fragebogen war schon online. Sie können ihn stilllegen."
      );
    }
    await recordForm(gate.ctx, gate.form, "delete", [
      { key: "Name", before: gate.form.name, after: null },
    ]);
    return json({ success: true });
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const PUT = companyRoute(handlePut);
export const DELETE = companyRoute(handleDelete);
