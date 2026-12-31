import { NextRequest } from "next/server";
import { withHistory } from "@com.synergy/frontend-backend-dashboard/builder/history";
import {
  CODE_TEMPLATES,
  parseTemplate,
  templateChanges,
} from "@com.synergy/frontend-backend-dashboard/templates/templateList";
import {
  readTemplates,
  removeTemplate,
  saveTemplate,
  setStandardTemplate,
} from "@com.synergy/frontend-backend-dashboard/templates/templateStore";
import { json, requireAdmin } from "../../_auth";
import { requireFeature } from "../../_features";
import { badRequest, failed, notFound, readJsonBody } from "../../_submitWrite";
import { recordTemplate } from "../_templates";
import { companyRoute } from "../../_company";

type Params = { params: { key: string } };

const CHANGED_MEANWHILE =
  "Jemand hat diese Vorlage gerade gespeichert. Laden Sie die Seite neu, damit nichts verloren geht. Ihre Änderungen sind noch nicht gespeichert.";

async function open(req: NextRequest, key: string) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate;
  const off = await requireFeature("stepTemplateEditor");
  if (off) return { error: off };
  const templates = await readTemplates();
  const template = templates.find((entry) => entry.key === key);
  return template
    ? { ctx: gate.ctx, templates, template }
    : { error: notFound() };
}

/**
 * Saves a Vorlage: { name, description, steps, version }. `version` is the
 * one the page was opened with; if somebody saved since, nothing is written.
 * Steps of existing Anfragen do not change.
 */
async function handlePut(req: NextRequest, { params }: Params) {
  const gate = await open(req, params.key);
  if ("error" in gate) return gate.error;
  const { template } = gate;
  try {
    const body = await readJsonBody(req);
    const parsed = parseTemplate(body);
    if ("error" in parsed) return badRequest(parsed.error);
    const version = (body as { version?: unknown }).version;
    const changes = templateChanges(template, parsed.value);
    let isSaved = version === template.version;
    if (isSaved) {
      await withHistory("templates", gate.ctx.dbUserId, async () => {
        isSaved = await saveTemplate(
          template.key,
          parsed.value,
          template.version
        );
        return isSaved ? changes : [];
      });
    }
    if (!isSaved) {
      return json(
        { success: false, error: CHANGED_MEANWHILE, code: "CHANGED" },
        409
      );
    }
    await recordTemplate(gate.ctx, "update", parsed.value.name, changes);
    return json({ success: true, data: { templates: await readTemplates() } });
  } catch (error) {
    return failed(error);
  }
}

/** { isStandard: true }: new Anfragen get this Vorlage from now on. */
async function handlePatch(req: NextRequest, { params }: Params) {
  const gate = await open(req, params.key);
  if ("error" in gate) return gate.error;
  const { template, templates } = gate;
  try {
    const body = (await readJsonBody(req)) as { isStandard?: unknown } | null;
    if (body?.isStandard !== true) return badRequest();
    if (!template.isStandard) {
      const changes = [
        {
          key: "Standard für neue Anfragen",
          before: templates.find((entry) => entry.isStandard)?.name ?? null,
          after: template.name,
        },
      ];
      await withHistory("templates", gate.ctx.dbUserId, async () => {
        await setStandardTemplate(template.key);
        return changes;
      });
      await recordTemplate(gate.ctx, "update", template.name, changes);
    }
    return json({ success: true, data: { templates: await readTemplates() } });
  } catch (error) {
    return failed(error);
  }
}

/**
 * „Auf Standard zurücksetzen“ for a Vorlage of the program, „Löschen“ for a
 * copy. If it was the standard, the first one of the program is it again.
 */
async function handleDelete(req: NextRequest, { params }: Params) {
  const gate = await open(req, params.key);
  if ("error" in gate) return gate.error;
  const { template } = gate;
  try {
    const original = CODE_TEMPLATES.find((t) => t.key === template.key);
    const changes = await withHistory(
      "templates",
      gate.ctx.dbUserId,
      async () =>
        (await removeTemplate(template.key))
          ? templateChanges(template, original ?? null)
          : []
    );
    await recordTemplate(
      gate.ctx,
      original ? "update" : "delete",
      template.name,
      changes
    );
    return json({ success: true, data: { templates: await readTemplates() } });
  } catch (error) {
    return failed(error);
  }
}

export const PUT = companyRoute(handlePut);
export const PATCH = companyRoute(handlePatch);
export const DELETE = companyRoute(handleDelete);
