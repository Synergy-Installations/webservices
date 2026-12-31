import { NextRequest } from "next/server";
import type { CustomFieldsView } from "@com.synergy/frontend-backend-dashboard/api/customFields";
import {
  parseValues,
  valueText,
} from "@com.synergy/frontend-backend-dashboard/builder/customFields";
import {
  loadValuesOf,
  saveValues,
} from "@com.synergy/frontend-backend-dashboard/builder/customValueStore";
import { recordChanges } from "../../../_audit";
import { json } from "../../../_auth";
import { projectRoute } from "../../../_company";
import {
  type FieldGate,
  type FieldScope,
  isFileForSubmit,
  openFields,
  visibleValues,
} from "../../../_customFields";
import { requireFeature } from "../../../_features";
import {
  badRequest,
  failed,
  forbidden,
  notFound,
  openSubmitForWrite,
  readJsonBody,
  type SubmitWriteGate,
} from "../../../_submitWrite";
import { refuse } from "../../../settings/_settings";

type Params = { params: { id: string } };

const SCOPES: readonly FieldScope[] = ["project", "step", "task"];

async function open(
  req: NextRequest,
  submitId: string,
  scope: unknown,
  stepId: unknown
): Promise<{ gate: SubmitWriteGate; fields: FieldGate } | { error: Response }> {
  if (!SCOPES.includes(scope as FieldScope)) return { error: badRequest() };
  const step = scope === "project" ? null : String(stepId ?? "");
  const gate = await openSubmitForWrite(
    req,
    submitId,
    step === null ? [] : [step]
  );
  if ("error" in gate) return gate;
  // Before the switch, so that strangers do not learn what is switched on.
  const fields = await openFields(gate, scope as FieldScope, step);
  if (!fields) return { error: forbidden() };
  const off = await requireFeature("ownFields");
  return off ? { error: off } : { gate, fields };
}

async function viewOf(fields: FieldGate, scope: FieldScope) {
  const stored = await loadValuesOf(scope, fields.targetIds);
  const data: CustomFieldsView = {
    fields: fields.fields.map((field) => ({
      ...field,
      mayChange: fields.mayChange(field),
    })),
    values: Object.fromEntries(
      fields.targetIds.map((id) => [
        id,
        visibleValues(fields.fields, stored.get(id)),
      ])
    ),
  };
  return json({ success: true, data });
}

/**
 * GET ?of=project | step | task &step=<id>
 *
 * The own fields of the company in this place and their values, only what
 * this person sees. „task“ answers for all tasks of the step at once.
 */
async function handleGet(req: NextRequest, { params }: Params) {
  const query = req.nextUrl.searchParams;
  const scope = query.get("of") ?? "project";
  const opened = await open(req, params.id, scope, query.get("step"));
  if ("error" in opened) return opened.error;
  try {
    return await viewOf(opened.fields, scope as FieldScope);
  } catch (error) {
    return failed(error);
  }
}

/** Saves some values: { of, step?, task?, values: { <field>: value } }. */
async function handlePut(req: NextRequest, { params }: Params) {
  const body = ((await readJsonBody(req)) ?? {}) as Record<string, unknown>;
  const opened = await open(req, params.id, body.of, body.step);
  if ("error" in opened) return opened.error;
  const { gate, fields } = opened;
  const scope = body.of as FieldScope;
  const targetId = scope === "task" ? String(body.task) : fields.targetIds[0];
  if (!fields.targetIds.includes(targetId)) return notFound();

  try {
    const parsed = parseValues(
      fields.fields.filter(fields.mayChange),
      fields.person,
      body.values,
      isFileForSubmit(gate.submitId)
    );
    if ("errors" in parsed) return refuse(parsed.errors);
    const before = (await loadValuesOf(scope, [targetId])).get(targetId) ?? {};
    await saveValues(
      { target: scope, targetId, submitId: gate.submitId },
      parsed.values
    );
    const isProject = scope === "project";
    await recordChanges(
      gate.ctx,
      {
        entityType: isProject ? "submit" : "step",
        entityId: isProject ? gate.submitId : String(body.step),
        submitId: gate.submitId,
      },
      "update",
      "value",
      fields.fields
        .filter(({ id }) => id in parsed.values)
        .map((field) => ({
          key: field.label,
          before: valueText(field, before[field.id]) || null,
          after: valueText(field, parsed.values[field.id]) || null,
        }))
        .filter((change) => change.before !== change.after)
    );
    return await viewOf(fields, scope);
  } catch (error) {
    return failed(error);
  }
}

export const GET = projectRoute(handleGet, { inClosed: true });
export const PUT = projectRoute(handlePut);
