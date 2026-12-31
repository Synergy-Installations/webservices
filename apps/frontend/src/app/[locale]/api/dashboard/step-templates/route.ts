import { NextRequest } from "next/server";
import { withHistory } from "@com.synergy/frontend-backend-dashboard/builder/history";
import { canCreateProjects } from "@com.synergy/frontend-backend-dashboard/access";
import { templateChanges } from "@com.synergy/frontend-backend-dashboard/templates/templateList";
import {
  copyTemplate,
  loadTemplates,
  readTemplates,
} from "@com.synergy/frontend-backend-dashboard/templates/templateStore";
import { json, requireAdmin, requireUser } from "../_auth";
import { requireFeature } from "../_features";
import { badRequest, failed, forbidden, readJsonBody } from "../_submitWrite";
import { recordTemplate } from "./_templates";
import { companyRoute } from "../_company";

/** The Vorlagen to choose from, for who may create steps with them. */
async function handleGet(req: NextRequest) {
  const gate = await requireUser(req);
  if ("error" in gate) return gate.error;
  if (!canCreateProjects(gate.ctx)) return forbidden();
  try {
    return json({ success: true, data: { templates: await loadTemplates() } });
  } catch (error) {
    return failed(error);
  }
}

/** „Kopie anlegen“: { copyOf: key }. Admins only. */
async function handlePost(req: NextRequest) {
  const gate = await requireAdmin(req);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("stepTemplateEditor");
  if (off) return off;
  try {
    const body = (await readJsonBody(req)) as { copyOf?: unknown } | null;
    const source = (await readTemplates()).find(
      (template) => template.key === body?.copyOf
    );
    if (!source) return badRequest("Diese Vorlage gibt es nicht mehr.");
    const content = {
      name: `Kopie von ${source.name}`.slice(0, 100),
      description: source.description,
      steps: source.steps,
    };
    const changes = templateChanges(null, content);
    let key = "";
    await withHistory("templates", gate.ctx.dbUserId, async () => {
      key = await copyTemplate(content);
      return changes;
    });
    await recordTemplate(gate.ctx, "create", content.name, changes);
    return json(
      { success: true, data: { key, templates: await readTemplates() } },
      201
    );
  } catch (error) {
    return failed(error);
  }
}

export const GET = companyRoute(handleGet);
export const POST = companyRoute(handlePost);
