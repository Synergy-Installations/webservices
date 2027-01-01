/** What the server asks about „Leistungen“. Server only. */
import { answersByKey } from "../builder/answerValues";
import { loadValues } from "../builder/customValueStore";
import { loadSetup } from "../builder/setupStore";
import type { ProjectValues } from "../builder/valueConditions";
import SubmitModel from "../db/models/submit";
import { isFeatureOn } from "../platform/featureStore";
import { submitScopeOf } from "../templates/templateMatching";
import { standardOf } from "../templates/templateList";
import { loadTemplates } from "../templates/templateStore";
import type { Service, ServiceSetup } from "./definition";
import { serviceKeysOf } from "./ofProject";
import { buildServiceSteps, type ServiceStep } from "./steps";

/** All of them, also those switched off; [] while the function is off. */
export async function loadServices(): Promise<Service[]> {
  return (await isFeatureOn("services"))
    ? (await loadSetup("services")).services
    : [];
}

export interface ProjectOfServices {
  _id: unknown;
  data?: unknown;
  manual?: unknown;
  services?: unknown;
}
/** What of a project has to be read for these questions. */
export const SERVICE_FIELDS = "data manual services";

/** Everything a condition of a service or a Vorlage can ask about. */
export async function valuesOfProject(
  submit: ProjectOfServices
): Promise<ProjectValues> {
  const [fields, services] = await Promise.all([
    isFeatureOn("ownFields").then((isOn) =>
      isOn ? loadValues("project", String(submit._id)) : {}
    ),
    loadSetup("services"),
  ]);
  return {
    answer: answersByKey(submit),
    field: fields,
    service: { service: serviceKeysOf(submit, services.services) },
  };
}

/** The steps a project with these services can have. */
export async function stepsForProject(
  submit: ProjectOfServices,
  services: readonly Service[]
): Promise<ServiceStep[]> {
  const [templates, values] = await Promise.all([
    loadTemplates(),
    valuesOfProject({
      ...submit,
      services: services.map(({ key, name }) => ({ key, name })),
    }),
  ]);
  return buildServiceSteps({
    services,
    templates,
    standard: standardOf(templates),
    scope: submitScopeOf(submit),
    values,
  });
}

/** How many projects have each of these services, by its key. */
export async function projectsPerService(
  keys: readonly string[]
): Promise<Record<string, number>> {
  const counted = await Promise.all(
    keys.map(
      async (key) =>
        [
          key,
          await SubmitModel.countDocuments({ "services.key": key }),
        ] as const
    )
  );
  return Object.fromEntries(counted);
}

/** Errors for services that would go although projects have them. */
export async function usedServices(
  before: ServiceSetup,
  after: ServiceSetup
): Promise<Record<string, string> | null> {
  const gone = before.services.filter(
    ({ key }) => !after.services.some((service) => service.key === key)
  );
  if (!gone.length) return null;
  const used = await projectsPerService(gone.map(({ key }) => key));
  const errors = gone.flatMap(({ key, name }): [string, string][] =>
    used[key]
      ? [
          [
            "services",
            used[key] === 1
              ? `„${name}“ gehört zu einem Projekt. Schalten Sie die Leistung aus, statt sie zu löschen.`
              : `„${name}“ gehört zu ${used[key]} Projekten. Schalten Sie die Leistung aus, statt sie zu löschen.`,
          ],
        ]
      : []
  );
  return errors.length ? Object.fromEntries(errors) : null;
}
