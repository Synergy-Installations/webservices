import { NextRequest } from "next/server";
import {
  canCreateProjects,
  canReadSubmit,
  isOfficeStaff,
} from "@com.synergy/frontend-backend-dashboard/access";
import { isObject } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import type { Service } from "@com.synergy/frontend-backend-dashboard/services/definition";
import {
  asSubmitServices,
  serviceKeysOf,
  servicesOf,
} from "@com.synergy/frontend-backend-dashboard/services/ofProject";
import type { ProjectServicesView } from "@com.synergy/frontend-backend-dashboard/services/projectView";
import {
  loadServices,
  SERVICE_FIELDS,
  stepsForProject,
} from "@com.synergy/frontend-backend-dashboard/services/serviceStore";
import Step from "@com.synergy/frontend-backend-dashboard/step";
import Submit from "@com.synergy/frontend-backend-dashboard/submit";
import {
  compareWithSteps,
  normalizeLabel,
} from "@com.synergy/frontend-backend-dashboard/templateMatching";
import { recordChanges } from "../../../_audit";
import { json } from "../../../_auth";
import { projectRoute } from "../../../_company";
import { requireFeature } from "../../../_features";
import { createTemplateSteps } from "../../../_stepTemplates";
import {
  badRequest,
  failed,
  forbidden,
  initialContentAccess,
  notFound,
  openSubmitForWrite,
  readJsonBody,
  type SubmitWriteGate,
} from "../../../_submitWrite";

type Params = { params: { id: string } };
type Project = {
  _id: unknown;
  data?: unknown;
  manual?: unknown;
  services?: unknown;
};

/** Like the steps of a Vorlage: admins and who may create projects. */
const mayChange = async (gate: SubmitWriteGate): Promise<boolean> =>
  canCreateProjects(gate.ctx) && (await gate.mayWriteSubmit("steps"));

const readProject = (submitId: string) =>
  Submit.findById(submitId, SERVICE_FIELDS).lean<Project>();

/** In the order of the list; those that are gone last. */
function wanted(
  keys: readonly string[],
  services: readonly Service[],
  project: Project
) {
  const stored = servicesOf(project);
  const known = services.filter(
    ({ key, isOn }) => isOn || stored.some((entry) => entry.key === key)
  );
  const order = [
    ...known.map(({ key }) => key),
    ...stored.map(({ key }) => key),
  ];
  return {
    isKnown: keys.every((key) => order.includes(key)),
    next: asSubmitServices(
      order.filter((key) => keys.includes(key)),
      known,
      stored
    ),
  };
}

/**
 * The services of a project, which others there are, and the steps that
 * would come with `?keys=a,b`. For the office only.
 */
async function handleGet(req: NextRequest, { params }: Params) {
  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("services");
  if (off) return off;
  try {
    const isAllowed =
      (isOfficeStaff(gate.ctx) || (await mayChange(gate))) &&
      (await canReadSubmit(gate.ctx, gate.submit, gate.getEmailAddresses));
    if (!isAllowed) return forbidden();
    const [project, services] = await Promise.all([
      readProject(gate.submitId),
      loadServices(),
    ]);
    if (!project) return notFound();
    const stored = servicesOf(project);
    const asked = req.nextUrl.searchParams.get("keys");
    const { next } = wanted(asked?.split(",") ?? [], services, project);
    const chosen = services.filter(({ key }) =>
      next.some((entry) => entry.key === key)
    );
    const steps = chosen.length
      ? compareWithSteps(
          await stepsForProject(project, chosen),
          (
            await Step.find({ submitId: gate.submitId }, "title").lean<
              { title?: string }[]
            >()
          ).map(({ title }) => title)
        )
      : [];
    const data: ProjectServicesView = {
      services: stored,
      assumed: stored.length ? [] : serviceKeysOf(project, services),
      choices: services
        .filter(
          ({ key, isOn }) => isOn || stored.some((entry) => entry.key === key)
        )
        .map(({ key, name, icon }) => ({ key, name, icon })),
      steps: steps
        .filter(({ exists }) => !exists)
        .map(({ key, title, tasks, proposed, hint, ...step }) => ({
          key,
          title,
          tasks: tasks.length,
          proposed,
          ...(hint ? { hint } : {}),
          services: (step as { services?: string[] }).services ?? [],
        })),
      mayChange: await mayChange(gate),
    };
    return json({ success: true, data });
  } catch (error) {
    return failed(error);
  }
}

/**
 * { keys, stepKeys? }: the project is about these services from now on, and
 * gets the chosen steps it does not have yet. No step is ever deleted or
 * made twice; those with the same name only learn what they belong to.
 */
async function handlePut(req: NextRequest, { params }: Params) {
  const gate = await openSubmitForWrite(req, params.id);
  if ("error" in gate) return gate.error;
  const off = await requireFeature("services");
  if (off) return off;
  try {
    if (!(await mayChange(gate))) {
      return forbidden(
        "Leistungen ändern dürfen nur Admins und wer Projekte anlegen darf."
      );
    }
    const body = await readJsonBody(req);
    const input = isObject(body) ? body : {};
    const keys = input.keys;
    const stepKeys = input.stepKeys ?? [];
    const isText = (value: unknown): value is string =>
      typeof value === "string";
    if (
      !Array.isArray(keys) ||
      !keys.every(isText) ||
      !Array.isArray(stepKeys) ||
      !stepKeys.every(isText)
    ) {
      return badRequest("Bitte die Seite neu laden.");
    }
    const [project, services] = await Promise.all([
      readProject(gate.submitId),
      loadServices(),
    ]);
    if (!project) return notFound();
    const { isKnown, next } = wanted(keys, services, project);
    if (!isKnown) return badRequest("Diese Leistung gibt es nicht mehr.");
    const chosen = services.filter(({ key }) =>
      next.some((entry) => entry.key === key)
    );
    const steps = chosen.length ? await stepsForProject(project, chosen) : [];
    if (!stepKeys.every((key) => steps.some((step) => step.key === key))) {
      return badRequest("Diesen Schritt gibt es in der Vorlage nicht.");
    }
    const access = await initialContentAccess(gate, {}, "steps");
    if ("error" in access) return access.error;

    const before = servicesOf(project);
    await Submit.updateOne(
      { _id: gate.submitId },
      next.length ? { $set: { services: next } } : { $unset: { services: 1 } }
    );
    const names = (list: readonly { name: string }[]) =>
      list.map(({ name }) => name).join(", ") || null;
    await recordChanges(
      gate.ctx,
      {
        entityType: "submit",
        entityId: gate.submitId,
        submitId: gate.submitId,
      },
      "update",
      "value",
      [{ key: "Leistungen", before: names(before), after: names(next) }]
    );
    await nameSteps(gate.submitId, steps, next);
    const { created } = await createTemplateSteps({
      submitId: gate.submitId,
      template: steps,
      stepKeys,
      access,
      actor: gate.ctx,
    });
    return json({ success: true, data: { services: next, created } });
  } catch (error) {
    return failed(error);
  }
}

/** Which services the steps that are there already belong to. */
async function nameSteps(
  submitId: string,
  steps: readonly { title: string; services: string[] }[],
  services: readonly { key: string }[]
): Promise<void> {
  const existing = await Step.find({ submitId }, "title serviceKeys").lean<
    { _id: unknown; title?: string; serviceKeys?: string[] }[]
  >();
  const keys = services.map(({ key }) => key);
  for (const step of existing) {
    const own = steps.find(
      ({ title }) => normalizeLabel(title) === normalizeLabel(step.title)
    );
    const before = step.serviceKeys ?? [];
    const after = keys.filter(
      (key) => before.includes(key) || own?.services.includes(key)
    );
    if (before.join() === after.join()) continue;
    await Step.updateOne(
      { _id: step._id, submitId },
      after.length
        ? { $set: { serviceKeys: after } }
        : { $unset: { serviceKeys: 1 } }
    );
  }
}

export const GET = projectRoute(handleGet);
export const PUT = projectRoute(handlePut);
